#!/usr/bin/env bash
# Packs each public package of the checkout with bun, which turns catalog: and workspace: ranges
# into exact versions, and lists each tarball with its SHA-256. A test-stage job runs it with no
# credential, so a package's build script never shares a runner with one; the publish job only
# checks the digests and publishes the tarballs.
# Run from the repo root. A private package is skipped.
# Usage: pack-npm-tarballs.sh
# Env: TARBALLS, the folder to write the tarballs to, one subfolder per package;
#      GITHUB_OUTPUT, the step's output file (unset: no output).
# Writes packed=<JSON array> to $GITHUB_OUTPUT: an entry per tarball, with folder, name, version,
# file (relative to $TARBALLS) and sha256.
set -euo pipefail

out=${TARBALLS:?TARBALLS is not set}
packed='[]'

# A package can import another's dist/ types, as skill-gate does agent-hooks, and bun install builds
# none, so build every package once, in dependency order, before the first pack.
bun run build

for manifest in packages/*/package.json; do
  dir=$(dirname "$manifest")
  name=$(jq -r .name "$manifest")
  version=$(jq -r .version "$manifest")

  if [ "$(jq -r '.private // false' "$manifest")" = true ]; then
    echo "skipping $name: private"
    continue
  fi

  folder=$(basename "$dir")
  mkdir -p "$out/$folder"
  (cd "$dir" && bun pm pack --destination "$out/$folder")

  file=$(cd "$out" && ls "$folder"/*.tgz)
  sha256=$(sha256sum "$out/$file" | cut -d' ' -f1)
  echo "packed $name@$version: $file $sha256"

  packed=$(jq -c --arg folder "$dir" --arg name "$name" --arg version "$version" --arg file "$file" \
    --arg sha256 "$sha256" '. + [{folder: $folder, name: $name, version: $version, file: $file, sha256: $sha256}]' \
    <<< "$packed")
done

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "packed=$packed" >> "$GITHUB_OUTPUT"
fi
