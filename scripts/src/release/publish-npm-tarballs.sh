#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it checks each tarball's SHA-256 against the packing job's list, skips a
# version npm holds already, and runs `npm publish <tarball> --ignore-scripts`.
# One failed package must not keep the rest from npm, so the loop keeps going and the script fails
# at the end. A tarball whose digest differs is never published.
# Usage: publish-npm-tarballs.sh
# Env: PACKED, the JSON array that pack-npm-tarballs.sh wrote (folder, name, version, file, sha256);
#      TARBALLS, the folder that holds the tarballs;
#      PATHS, a JSON array of the package folders to publish, e.g. ["packages/std"]
#      (empty: every packed package); a folder that was not packed fails the script.
set -euo pipefail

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
