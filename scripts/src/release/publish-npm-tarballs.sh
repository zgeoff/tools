#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it checks each tarball's SHA-256 against the packing job's list, skips a
# version npm holds already, skips a version whose release tag is at another commit, and runs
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
#      GH_TOKEN, a token that reads the repository's commits;
#      REPUBLISH, `true` to publish a version whose release tag is at another commit or missing.
set -euo pipefail

if [ -z "${REPOSITORY:-}" ] || [ -z "${SHA:-}" ]; then
  echo "::error::REPOSITORY and SHA must be set"
  exit 1
fi

tag_error=$(mktemp)
trap 'rm -f "$tag_error"' EXIT

# Prints the commit that a tag points at. Returns 1 for a tag that does not exist, which GitHub
# answers with HTTP 422 "No commit found for SHA", and 2 for any other failure of the read.
read_tag_commit() {
  local encoded sha
  encoded=$(jq -rn --arg tag "$1" '$tag | @uri')

  if sha=$(gh api "repos/$REPOSITORY/commits/$encoded" --jq .sha 2> "$tag_error"); then
    echo "$sha"
  elif grep -q "No commit found for SHA" "$tag_error"; then
    return 1
  else
    return 2
  fi
}

# Sets tag_state to found, missing or failed, and tag_sha to the tag's commit when found. The tag is
# <name>@<version>, or v<version> when that does not exist.
find_release_tag() {
  local status

  tag_state=found
  tag_sha=$(read_tag_commit "$1@$2") && return 0
  status=$?

  if [ "$status" -eq 1 ]; then
    tag_sha=$(read_tag_commit "v$2") && return 0
    status=$?
  fi

  tag_sha=""
  if [ "$status" -eq 1 ]; then tag_state=missing; else tag_state=failed; fi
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
    find_release_tag "$name" "$version"
    publish=false

    if [ "$tag_state" = failed ]; then
      echo "::error::$name@$version: reading its release tag failed: $(tr '\n' ' ' < "$tag_error")"
      failed=1
    elif [ "$tag_state" = found ] && [ "$tag_sha" = "$SHA" ]; then
      publish=true
    elif [ "${REPUBLISH:-}" = true ] && [ "$tag_state" = found ]; then
      echo "::warning::$name@$version: the tarball comes from $SHA, not from the commit of its release tag (${tag_sha:0:7})"
      publish=true
    elif [ "${REPUBLISH:-}" = true ]; then
      echo "::warning::$name@$version: has no release tag, and the tarball comes from $SHA"
      publish=true
    elif [ "$tag_state" = found ]; then
      echo "::warning::$name@$version: its release tag is at another commit (${tag_sha:0:7}), so this run's tarball is not that release"
    else
      echo "::warning::$name@$version: has no release tag, so this run's tarball is not that release"
    fi

    if [ "$publish" = true ]; then
      npm publish "$file" --ignore-scripts --provenance --access public || {
        echo "::error::$name@$version failed to publish"
        failed=1
      }
    fi
  fi
done <<< "$entries"

exit "$failed"
