#!/usr/bin/env bash
# Publishes the tarballs that a test-stage job packed, with npm, which can sign provenance where
# bun publish cannot (oven-sh/bun#15601). Under npm trusted publishing, it installs nothing and
# runs no package code: it checks each tarball's SHA-256 against the packing job's list, skips a
# version npm holds already, and runs `npm publish <tarball> --ignore-scripts`.
# Only a release pull request changes a package's version, so a version that npm lacks is a release
# that no run has shipped, and any passing run that holds it can ship it.
# A prerelease such as 9.0.0-rc.1 goes out under the next dist-tag, so it never moves latest. A
# plain x.y.z version gets npm's own default, latest, with no --tag, so npm still refuses to move
# latest back to a version below the one it holds. Any other version, or a tarball whose
# package.json sets its own dist-tag, is refused.
# When sigstore's transparency log answers npm's provenance upload with a 409
# (TLOG_CREATE_ENTRY_ERROR), npm's own retry of a timed-out upload found the entry its first try
# wrote, and the version did not land. A new npm publish signs with a new key and so writes a new
# entry, so the script checks npm and, when the version is still missing, publishes once more.
# One failed package must not keep the rest from npm, so the loop keeps going and the script fails
# at the end. A tarball whose digest differs is never published.
# Usage: publish-npm-tarballs.sh
# Env: PACKED, the JSON array that pack-npm-tarballs.sh wrote (folder, name, version, file, sha256);
#      TARBALLS, the folder that holds the tarballs.
set -euo pipefail

# Parsing here fails a malformed list, so it never publishes nothing.
entries=$(jq -c '.[]' <<< "$PACKED")
failed=0

# Prints false when the tarball's package.json sets neither tag nor publishConfig.tag, which npm
# would use in place of --tag; anything else, an unreadable tarball included, counts as set.
sets_dist_tag() {
  tar -xzOf "$1" package/package.json 2> /dev/null |
    jq '.tag != null or .publishConfig.tag? != null' 2> /dev/null || echo unreadable
}

# Runs npm publish for the current tarball, streaming its output and keeping a copy in publish_log.
publish_log=$(mktemp)
trap 'rm -f "$publish_log"' EXIT
publish_tarball() {
  npm publish "$file" --ignore-scripts --provenance --access public "${tag_args[@]}" 2>&1 |
    tee "$publish_log"
}

# Succeeds when the last publish failed on sigstore's 409. @sigstore/sign throws the code
# TLOG_CREATE_ENTRY_ERROR with the message "error creating tlog entry - (<status>) <message>", and
# npm prints each on its own error line. The same code covers other statuses, so the status must sit
# right after the message's dash.
hit_tlog_conflict() {
  grep -qxE 'npm (error|ERR!) code TLOG_CREATE_ENTRY_ERROR' "$publish_log" &&
    grep -qE '^npm (error|ERR!) error creating tlog entry - \(409\)' "$publish_log"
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
  elif [ "$(sets_dist_tag "$file")" != false ]; then
    echo "::error::$name@$version: its package.json sets tag or publishConfig.tag, which npm takes over --tag; remove it"
    failed=1
  elif [[ $(npm view "$name" version 2>&1) == *E404* ]]; then
    echo "::warning::$name is not on npm yet, and trusted publishing cannot create a package; publish its first version by hand"
  else
    if publish_tarball; then
      :
    elif ! hit_tlog_conflict; then
      echo "::error::$name@$version failed to publish"
      failed=1
    elif [ "$(npm view "$name@$version" version 2> /dev/null)" = "$version" ]; then
      echo "$name@$version landed on npm despite a sigstore 409 (TLOG_CREATE_ENTRY_ERROR)"
    else
      echo "::warning::$name@$version hit a sigstore 409 (TLOG_CREATE_ENTRY_ERROR); publishing it once more"
      publish_tarball || {
        echo "::error::$name@$version failed to publish"
        failed=1
      }
    fi
  fi
done <<< "$entries"

exit "$failed"
