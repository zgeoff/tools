#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it publishes nothing unless a release tag points at the run's commit, checks
# each tarball's SHA-256 against the packing job's list, skips a version npm holds already, and runs
# `npm publish <tarball> --ignore-scripts`.
# A prerelease such as 9.0.0-rc.1 goes out under the next dist-tag, so it never moves latest. A
# plain x.y.z version gets npm's own default, latest, with no --tag, so npm still refuses to move
# latest back to a version below the one it holds. Any other version, or a tarball whose
# package.json sets its own dist-tag, is refused.
# One failed package must not keep the rest from npm, so the loop keeps going and the script fails
# at the end. A tarball whose digest differs is never published.
# Usage: publish-npm-tarballs.sh
# Env: PACKED, the JSON array that pack-npm-tarballs.sh wrote (folder, name, version, file, sha256);
#      TARBALLS, the folder that holds the tarballs;
#      PATHS, a JSON array of the package folders to publish, e.g. ["packages/std"]
#      (empty: every packed package); a folder that was not packed fails the script;
#      REPOSITORY, the owner/name of the repository that holds the release tags;
#      SHA, the commit this run built;
#      GH_TOKEN, a token that reads the repository's tags;
#      REPUBLISH, `true` to publish without a release tag at the run's commit.
set -euo pipefail

if [ -z "${REPOSITORY:-}" ] || [ -z "${SHA:-}" ]; then
  echo "::error::REPOSITORY and SHA must be set"
  exit 1
fi

# An npm version can't be replaced, and a later run's tarballs hold commits that the release lacks,
# so a run publishes a version only when a tag that names it points at the run's commit. The tag
# must name the package's version, because other tags can sit on a commit. This reads the names of
# every tag at the commit, and the loop matches each version against them.
tags='[]'

if [ "${REPUBLISH:-}" = true ]; then
  echo "::warning::publishing from ${SHA:0:7} without checking for a release tag"
else
  # shellcheck disable=SC2016 # the $owner, $name and $endCursor are GraphQL variables, not shell
  query='query($owner:String!,$name:String!,$endCursor:String){repository(owner:$owner,name:$name){refs(refPrefix:"refs/tags/",first:100,after:$endCursor){nodes{name target{oid ... on Tag{target{oid}}}} pageInfo{hasNextPage endCursor}}}}'

  tags=$(gh api graphql --paginate -f owner="${REPOSITORY%%/*}" -f name="${REPOSITORY#*/}" -f query="$query" 2> /dev/null |
    jq -sc --arg sha "$SHA" \
      '[.[].data.repository.refs.nodes | if type == "array" then .[] else error("nodes") end
        | select(.target.oid == $sha or .target.target.oid == $sha) | .name
        | if type == "string" then . else error("name") end]' 2> /dev/null) || tags=""

  if [ -z "$tags" ]; then
    echo "::error::reading the tags of $REPOSITORY failed"
    exit 1
  fi
fi

# True when a tag is v<version>, or ends with -v<version> or @<version>, as release-please writes
# them, so v1.2.0, std-v1.2.0 and pkg@1.2.0 name 1.2.0, and v11.2.0 and v9.0.0-rc-1.2.0 do not.
names_version() {
  jq -n --argjson tags "$tags" --arg version "$1" \
    'any($tags[]; . == "v\($version)" or endswith("-v\($version)") or endswith("@\($version)"))'
}

# A path the packing job did not pack is a typo or a private package, never a success: fail before
# publishing anything. Parsing here also fails a malformed list, so it never publishes nothing.
if [ -n "${PATHS:-}" ]; then
  unknown=$(jq -r --arg paths "$PATHS" \
    '[.[].folder] as $folders | ($paths | fromjson)[] | select(. as $path | $folders | index($path) | not)' \
    <<< "$PACKED")

  if [ -n "$unknown" ]; then
    echo "::error::PATHS names no packed package: $unknown"
    exit 1
  fi
fi

entries=$(jq -c --arg paths "${PATHS:-}" \
  '.[] | select($paths == "" or (.folder as $folder | ($paths | fromjson) | index($folder)))' <<< "$PACKED")
failed=0

# Prints false when the tarball's package.json sets neither tag nor publishConfig.tag, which npm
# would use in place of --tag; anything else, an unreadable tarball included, counts as set.
sets_dist_tag() {
  tar -xzOf "$1" package/package.json 2> /dev/null |
    jq '.tag != null or .publishConfig.tag? != null' 2> /dev/null || echo unreadable
}

number='(0|[1-9][0-9]*)'
identifier="($number|[0-9]*[A-Za-z-][0-9A-Za-z-]*)"
release_version="^$number\\.$number\\.$number\$"
prerelease_version="^$number\\.$number\\.$number-$identifier(\\.$identifier)*\$"

while IFS= read -r entry; do
  [ -n "$entry" ] || continue
  name=$(jq -r .name <<< "$entry")
  version=$(jq -r .version <<< "$entry")
  file="$TARBALLS/$(jq -r .file <<< "$entry")"
  expected=$(jq -r .sha256 <<< "$entry")
  tag_args=()
  [[ $version =~ $prerelease_version ]] && tag_args=(--tag next)

  if [ "$(jq -c .version <<< "$entry")" != "\"$version\"" ] ||
    { ! [[ $version =~ $release_version ]] && [ ${#tag_args[@]} -eq 0 ]; }; then
    echo "::error::$name@$version: only an x.y.z or x.y.z-<prerelease> SemVer version goes to npm"
    failed=1
  elif [ "$(npm view "$name@$version" version 2> /dev/null)" = "$version" ]; then
    echo "skipping $name@$version: already published"
  elif [ ! -f "$file" ] || [ "$(sha256sum "$file" | cut -d' ' -f1)" != "$expected" ]; then
    echo "::error::$name@$version: the tarball is missing or its SHA-256 is not $expected"
    failed=1
  elif [ "${REPUBLISH:-}" != true ] && [ "$(names_version "$version")" != true ]; then
    echo "::warning::$name@$version: no release tag for it points at ${SHA:0:7}, so this run's tarball is not that release; not publishing"
  elif [ "$(sets_dist_tag "$file")" != false ]; then
    echo "::error::$name@$version: its package.json sets tag or publishConfig.tag, which npm takes over --tag; remove it"
    failed=1
  else
    npm publish "$file" --ignore-scripts --provenance --access public "${tag_args[@]}" || {
      echo "::error::$name@$version failed to publish"
      failed=1
    }
  fi
done <<< "$entries"

exit "$failed"
