#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it publishes nothing unless a release tag points at the run's commit, checks
# each tarball's SHA-256 against the packing job's list, skips a version npm holds already, and runs
# `npm publish <tarball> --ignore-scripts`.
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
# so a run publishes only when a release tag points at its own commit. The newest 100 tags are
# enough, because the tag for this commit is new.
if [ "${REPUBLISH:-}" = true ]; then
  echo "::warning::publishing from ${SHA:0:7} without checking for a release tag"
else
  # shellcheck disable=SC2016 # the $owner and $name are GraphQL variables, not shell
  query='query($owner:String!,$name:String!){repository(owner:$owner,name:$name){refs(refPrefix:"refs/tags/",first:100,orderBy:{field:TAG_COMMIT_DATE,direction:DESC}){nodes{target{oid ... on Tag{target{oid}}}}}}}'

  tagged=$(gh api graphql -f owner="${REPOSITORY%%/*}" -f name="${REPOSITORY#*/}" -f query="$query" 2> /dev/null |
    jq -r --arg sha "$SHA" \
      '[.data.repository.refs.nodes[].target | .oid == $sha or .target.oid == $sha] | any' 2> /dev/null) || tagged=""

  if [ "$tagged" != true ] && [ "$tagged" != false ]; then
    echo "::error::reading the tags of $REPOSITORY failed"
    exit 1
  fi

  if [ "$tagged" = false ]; then
    echo "::warning::no release tag points at ${SHA:0:7}, so this run's tarballs are not a release; publishing nothing"
    exit 0
  fi
fi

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

while IFS= read -r entry; do
  [ -n "$entry" ] || continue
  name=$(jq -r .name <<< "$entry")
  version=$(jq -r .version <<< "$entry")
  file="$TARBALLS/$(jq -r .file <<< "$entry")"
  expected=$(jq -r .sha256 <<< "$entry")

  if [ "$(npm view "$name@$version" version 2> /dev/null)" = "$version" ]; then
    echo "skipping $name@$version: already published"
  elif [ ! -f "$file" ] || [ "$(sha256sum "$file" | cut -d' ' -f1)" != "$expected" ]; then
    echo "::error::$name@$version: the tarball is missing or its SHA-256 is not $expected"
    failed=1
  else
    npm publish "$file" --ignore-scripts --provenance --access public || {
      echo "::error::$name@$version failed to publish"
      failed=1
    }
  fi
done <<< "$entries"

exit "$failed"
