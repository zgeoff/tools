#!/usr/bin/env bash
# Reports a tag that names a commit this run did not test. pick-release-tag-mode.sh lets
# release-please tag only a merge commit at or before <sha>. The pinned action reads the live branch,
# but release-please opens no release PR while a merged one is untagged, so no newer release PR can
# merge between the two steps. The script checks that: it warns for each release whose commit is
# not <sha> or an ancestor of it, and exits 0, because failing would only stop this run's publish,
# which ships the tarballs of <sha>.
# Run in a clone that holds the history of <sha>.
# Usage: verify-release-tags.sh <sha>
# Env: RELEASE_OUTPUTS, the JSON of the release-please step's outputs: each path's <path>--sha and
#      <path>--tag_name, or sha and tag_name for the root path;
#      GITHUB_STEP_SUMMARY, the step's file (unset: not written).
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: verify-release-tags.sh <sha>" >&2
  exit 2
fi

sha=$1

while IFS=$'\t' read -r key tagged; do
  [ -n "$key" ] || continue
  prefix=${key%sha}
  tag=$(jq -r --arg key "${prefix}tag_name" '.[$key] // "an unnamed tag"' <<< "$RELEASE_OUTPUTS")

  if [ "$tagged" = "$sha" ] || git merge-base --is-ancestor "$tagged" "$sha" 2> /dev/null; then
    echo "$tag names $tagged, which the tested commit $sha contains"
  else
    note="$tag names $tagged, which the tested commit $sha does not contain; the push run of $tagged tests it and publishes it"
    echo "::warning::$note"

    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      echo "$note" >> "$GITHUB_STEP_SUMMARY"
    fi
  fi
done < <(jq -r 'to_entries[] | select(.key == "sha" or (.key | endswith("--sha"))) | [.key, .value] | @tsv' \
  <<< "$RELEASE_OUTPUTS")
