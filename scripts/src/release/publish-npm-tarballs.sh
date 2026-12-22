#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it publishes a package only when the tag of its own release points at the
# run's commit, checks each tarball's SHA-256 against the packing job's list, skips a version npm
# holds already, and runs `npm publish <tarball> --ignore-scripts`.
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
#      GH_TOKEN, a token that reads the repository's tags and files;
#      REPUBLISH, `true` to publish without a release tag at the run's commit.
set -euo pipefail

if [ -z "${REPOSITORY:-}" ] || [ -z "${SHA:-}" ]; then
  echo "::error::REPOSITORY and SHA must be set"
  exit 1
fi

# An npm version can't be replaced, and a later run's tarballs hold commits that the release lacks,
# so a run publishes a package only when the tag of its release points at the run's commit. Two
# packages can share a version, so the tag must name the package's release as well as the version.
# This reads the names of every tag at the commit, and the commit's release-please-config.json,
# which says which release holds each package and how its tag looks.
tags='[]'
config=null

if [ "${REPUBLISH:-}" = true ]; then
  echo "::warning::publishing from ${SHA:0:7} without checking for a release tag"
else
  # shellcheck disable=SC2016 # each $ is a GraphQL variable, not shell
  query='query($owner:String!,$name:String!,$config:String!,$endCursor:String){repository(owner:$owner,name:$name){object(expression:$config){... on Blob{text}} refs(refPrefix:"refs/tags/",first:100,after:$endCursor){nodes{name target{oid ... on Tag{target{oid}}}} pageInfo{hasNextPage endCursor}}}}'

  answer=$(gh api graphql --paginate -f owner="${REPOSITORY%%/*}" -f name="${REPOSITORY#*/}" \
    -f config="$SHA:release-please-config.json" -f query="$query" 2> /dev/null) || answer=""

  tags=$(jq -sc --arg sha "$SHA" \
    'if length == 0 then error("empty") else . end
      | [.[].data.repository.refs.nodes | if type == "array" then .[] else error("nodes") end
        | select(.target.oid == $sha or .target.target.oid == $sha) | .name
        | if type == "string" then . else error("name") end]' <<< "$answer" 2> /dev/null) || tags=""

  if [ -z "$tags" ]; then
    echo "::error::reading the tags of $REPOSITORY failed"
    exit 1
  fi

  # The object is null when the commit has no such file. A file that is not a JSON object fails.
  if ! config=$(jq -sc '.[0].data.repository.object | if . == null then null
    else .text | fromjson | if type == "object" then . else error("config") end end' \
    <<< "$answer" 2> /dev/null); then
    echo "::error::reading release-please-config.json of $REPOSITORY at ${SHA:0:7} failed"
    exit 1
  fi
fi

# True when a tag is the one release-please writes for the package's release at its version. The
# release is the config entry for the package's folder, or the one whose extra-files set the version
# in the folder's package.json. When the root is the only entry and its tag names no component, it
# releases the whole repo. The tag's shape comes from the entry, or from the top level of the
# config, with release-please's defaults. An entry that sets no component takes the package's name
# without its scope. A package that no release holds has no tag. In a repo without a config, the tag
# is v<version>, or the package's name, with or without its scope, then -v<version> or @<version>.
names_release() {
  jq -n --argjson tags "$tags" --argjson config "$config" --arg folder "$1" --arg name "$2" \
    --arg version "$3" '
      def unscoped: sub("^@[^/]+/"; "");
      def setting($entry; $key; $default):
          [$entry[$key], $config[$key], $default] | map(select(. != null)) | first;
        if $config == null then
          ["v\($version)", (($name, ($name | unscoped)) | "\(.)-v\($version)", "\(.)@\($version)")]
        else
          [$config.packages // {} | to_entries[] | .key as $path | .value as $entry
            | (if $path == "." then "" else "\($path)/" end) as $prefix
            | ($entry["extra-files"] // []
                | map(if type == "string" then . elif .jsonpath == "$.version" then .path else empty end
                  | if startswith("/") then .[1:] else "\($prefix)\(.)" end)) as $files
            | setting($entry; "include-component-in-tag"; true) as $named
            | select($folder == $path or ($path == "." and ($named | not) and ($config.packages | length) == 1)
                or any($files[]; . == "\($folder)/package.json"))
            | ($entry.component // $config.component // ($entry["package-name"]
                // if $folder == $path then $name else null end | if . then unscoped else . end)) as $component
            | (if setting($entry; "include-v-in-tag"; true) then "v" else "" end) as $v
            | if $named | not then "\($v)\($version)"
              elif $component == null then empty
              else "\($component)\(setting($entry; "tag-separator"; "-"))\($v)\($version)" end]
        end
      | any(.[]; . as $tag | any($tags[]; . == $tag))'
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
  folder=$(jq -r .folder <<< "$entry")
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
  elif [ "${REPUBLISH:-}" != true ] && [ "$(names_release "$folder" "$name" "$version")" != true ]; then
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
