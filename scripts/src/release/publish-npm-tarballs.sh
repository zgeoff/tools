#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it checks each tarball's SHA-256 against the packing job's list, skips a
# version npm holds already, skips a version that this run's commit did not set, and runs
# `npm publish <tarball> --ignore-scripts`.
# One failed package must not keep the rest from npm, so the loop keeps going and the script fails
# at the end. A tarball whose digest differs is never published.
# Usage: publish-npm-tarballs.sh
# Env: PACKED, the JSON array that pack-npm-tarballs.sh wrote (folder, name, version, file, sha256);
#      an entry may name versionFile and versionKey, the JSON file and top-level key that hold its
#      version in the repo, when that is not <folder>/package.json's version;
#      TARBALLS, the folder that holds the tarballs;
#      PATHS, a JSON array of the package folders to publish, e.g. ["packages/std"]
#      (empty: every packed package); a folder that was not packed fails the script;
#      REPOSITORY, the owner/name of the repository that holds the packages;
#      SHA, the commit this run built;
#      GH_TOKEN, a token that reads the repository's contents;
#      REPUBLISH, `true` to publish a version that this run's commit did not set.
set -euo pipefail

if [ -z "${REPOSITORY:-}" ] || [ -z "${SHA:-}" ]; then
  echo "::error::REPOSITORY and SHA must be set"
  exit 1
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

# The commit before this run's, empty for a root commit. A read that fails, or that answers
# anything else, stops the script before it publishes.
if ! parent=$(gh api "repos/$REPOSITORY/commits/$SHA" --jq '.parents[0].sha // ""'); then
  echo "::error::reading the first parent of $SHA failed"
  exit 1
fi

if [ -n "$parent" ] && ! [[ $parent =~ ^[0-9a-f]{40}$ ]]; then
  echo "::error::the first parent of $SHA is not a commit SHA: $parent"
  exit 1
fi

gh_error=$(mktemp)
trap 'rm -f "$gh_error"' EXIT

# Reads the version that a JSON file holds under a top-level key at the parent commit. Sets
# parent_state to found, new (the file does not exist there, or there is no parent) or failed, and
# parent_version when it is read.
read_parent_version() {
  local file=${1#./} key=$2 body

  parent_version=""
  parent_state=found
  : > "$gh_error"

  if [ -z "$parent" ]; then
    parent_state=new
    return 0
  fi

  if ! body=$(gh api "repos/$REPOSITORY/contents/$file?ref=$parent" \
    -H "Accept: application/vnd.github.raw+json" 2> "$gh_error"); then
    if tail -n 1 "$gh_error" | grep -q '(HTTP 404)$'; then
      parent_state=new
    else
      parent_state=failed
    fi

    return 0
  fi

  if ! parent_version=$(jq -er --arg key "$key" '.[$key] | select(type == "string" and . != "")' <<< "$body" 2> /dev/null); then
    parent_version=""
    parent_state=failed
    echo "it holds no readable version under $key" > "$gh_error"
  fi
}

entries=$(jq -c --arg paths "${PATHS:-}" \
  '.[] | select($paths == "" or (.folder as $folder | ($paths | fromjson) | index($folder)))' <<< "$PACKED")
failed=0

while IFS= read -r entry; do
  [ -n "$entry" ] || continue
  name=$(jq -r .name <<< "$entry")
  version=$(jq -r .version <<< "$entry")
  folder=$(jq -r .folder <<< "$entry")
  version_key=$(jq -r '.versionKey // "version"' <<< "$entry")
  version_file=$(jq -r --arg default "${folder#./}" \
    '.versionFile // (if $default == "." or $default == "" then "package.json" else $default + "/package.json" end)' \
    <<< "$entry")
  file="$TARBALLS/$(jq -r .file <<< "$entry")"
  expected=$(jq -r .sha256 <<< "$entry")

  if [ "$(npm view "$name@$version" version 2> /dev/null)" = "$version" ]; then
    echo "skipping $name@$version: already published"
  elif [ ! -f "$file" ] || [ "$(sha256sum "$file" | cut -d' ' -f1)" != "$expected" ]; then
    echo "::error::$name@$version: the tarball is missing or its SHA-256 is not $expected"
    failed=1
  else
    read_parent_version "$version_file" "$version_key"
    publish=false

    if [ "$parent_state" = failed ]; then
      echo "::error::$name@$version: reading the version from $version_file at $parent failed: $(head -n 1 "$gh_error")"
      failed=1
    elif [ "$parent_state" = new ] || [ "$parent_version" != "$version" ]; then
      publish=true
    elif [ "${REPUBLISH:-}" = true ]; then
      echo "::warning::$name@$version: publishing from ${SHA:0:7}, which did not set this version"
      publish=true
    else
      echo "::warning::$name@$version: this run's commit did not set this version, so its tarball holds commits past the release"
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
