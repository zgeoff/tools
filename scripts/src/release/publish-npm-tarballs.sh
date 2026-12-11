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
#      REPUBLISH, `true` to publish without a release tag at the run's commit;
#      DIST_TAG, `latest` (unset: latest) or `next`. A latest run refuses a prerelease version. A
#      next run publishes only `-next.` versions, under the next tag, and needs no release tag,
#      because each next version names the main run that packed it.
set -euo pipefail
dist_tag=${DIST_TAG:-latest}
if [ "$dist_tag" != latest ] && [ "$dist_tag" != next ]; then
  echo "::error::DIST_TAG must be latest or next, not $dist_tag"
  exit 1
fi

if [ -z "${REPOSITORY:-}" ] || [ -z "${SHA:-}" ]; then
  echo "::error::REPOSITORY and SHA must be set"
  exit 1
fi

# An npm version can't be replaced, and a later run's tarballs hold commits that the release lacks,
# so a run publishes a version only when a tag that names it points at the run's commit. The tag
# must name the package's version, because other tags can sit on a commit. This reads the names of
# every tag at the commit, and the loop matches each version against them. A next run reads no tags.
tags='[]'

if [ "$dist_tag" = next ]; then
  :
elif [ "${REPUBLISH:-}" = true ]; then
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

# True when a tag ends with the version and the character before it is no digit or dot, so v1.2.0
# and pkg@1.2.0 name 1.2.0, and v11.2.0 and v1.2.0.1 do not.
names_version() {
  jq -n --argjson tags "$tags" --arg version "$1" \
    'any($tags[]; endswith($version) and length > ($version | length)
      and (.[length - ($version | length) - 1:length - ($version | length)] | test("[0-9.]") | not))'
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

next_version='^[0-9]+\.[0-9]+\.[0-9]+-next\.([0-9]+)$'
release_version='^[0-9]+\.[0-9]+\.[0-9]+$'

# Prints publish, tagged, unreadable or older for a next build. npm takes a `tag` or
# `publishConfig.tag` in the tarball's package.json over `--tag`, so any tag but next there could
# move another dist-tag. A build goes out only when its run number is above the one the next tag
# holds.
pick_next_gate() {
  local file=$1 name=$2 version=$3 manifest_tags tags current run
  manifest_tags=$(tar -xzOf "$file" package/package.json 2> /dev/null |
    jq -c '[.tag, .publishConfig.tag] | map(select(. != null and . != "next"))' 2> /dev/null) ||
    manifest_tags=""
  if [ "$manifest_tags" != '[]' ]; then
    echo tagged
    return
  fi
  tags=$(npm view "$name" dist-tags --json 2> /dev/null) || tags=""
  current=$(jq -er 'if type == "object" then .next // "" else error("tags") end' <<< "$tags" 2> /dev/null) || {
    echo unreadable
    return
  }
  [[ $version =~ $next_version ]]
  run=${BASH_REMATCH[1]}
  if [[ $current =~ $next_version ]] && [ "$run" -le "${BASH_REMATCH[1]}" ]; then
    echo older
    return
  fi
  echo publish
}

# A run publishes its next builds together or not at all: when one package's next tag holds a later
# run, an older run that published the rest would pin them to a sibling build that npm lacks. A
# rerun of the run that next names still publishes the packages that its first try missed.
later_run=""
if [ "$dist_tag" = next ]; then
  while IFS= read -r entry; do
    [ -n "$entry" ] || continue
    name=$(jq -r .name <<< "$entry")
    version=$(jq -r .version <<< "$entry")
    [[ $version =~ $next_version ]] || continue
    run=${BASH_REMATCH[1]}
    current=$(npm view "$name" dist-tags --json 2> /dev/null |
      jq -er 'if type == "object" then .next // "" else error("tags") end' 2> /dev/null) || {
      echo "::error::$name@$version: reading the dist-tags of $name failed, so the next tag could move back; rerun the job"
      exit 1
    }
    if [[ $current =~ $next_version ]] && [ "$run" -lt "${BASH_REMATCH[1]}" ]; then
      later_run="$name@$current"
      break
    fi
  done <<< "$entries"
fi

while IFS= read -r entry; do
  [ -n "$entry" ] || continue
  name=$(jq -r .name <<< "$entry")
  version=$(jq -r .version <<< "$entry")
  file="$TARBALLS/$(jq -r .file <<< "$entry")"
  expected=$(jq -r .sha256 <<< "$entry")

  if [ "$dist_tag" = next ] && ! [[ $version =~ $next_version ]]; then
    echo "skipping $name@$version: not a -next version"
  elif [ "$dist_tag" = next ] && [ -n "$later_run" ]; then
    echo "skipping $name@$version: next names $later_run, a later run's build, so this run publishes none"
  elif [ "$dist_tag" = latest ] && ! [[ $version =~ $release_version ]]; then
    echo "::error::$name@$version: only a plain x.y.z version goes out under latest; publish a -next build with DIST_TAG=next"
    failed=1
  elif [ "$(npm view "$name@$version" version 2> /dev/null)" = "$version" ]; then
    echo "skipping $name@$version: already published"
  elif [ ! -f "$file" ] || [ "$(sha256sum "$file" | cut -d' ' -f1)" != "$expected" ]; then
    echo "::error::$name@$version: the tarball is missing or its SHA-256 is not $expected"
    failed=1
  elif [ "$dist_tag" = latest ] && [ "${REPUBLISH:-}" != true ] && [ "$(names_version "$version")" != true ]; then
    echo "::warning::$name@$version: no release tag for it points at ${SHA:0:7}, so this run's tarball is not that release; not publishing"
  elif [ "$dist_tag" = next ]; then
    case $(pick_next_gate "$file" "$name" "$version") in
      tagged)
        echo "::error::$name@$version: the tarball's package.json sets a dist-tag other than next; pack it after stork next-versions"
        failed=1
        ;;
      unreadable)
        echo "::error::$name@$version: reading the dist-tags of $name failed, so the next tag could move back; rerun the job"
        failed=1
        ;;
      older)
        echo "skipping $name@$version: next already points at a later run's build"
        ;;
      *)
        npm publish "$file" --ignore-scripts --provenance --access public --tag next || {
          echo "::error::$name@$version failed to publish"
          failed=1
        }
        ;;
    esac
  else
    npm publish "$file" --ignore-scripts --provenance --access public || {
      echo "::error::$name@$version failed to publish"
      failed=1
    }
  fi
done <<< "$entries"

exit "$failed"
