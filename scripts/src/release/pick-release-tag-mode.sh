#!/usr/bin/env bash
# Decides whether the release job's release-please call may tag a release. A tag names the merge
# commit of a release PR, and the run tested only <sha>, so the call may tag only when the newest
# merged release PR that release-please has not tagged merged at <sha> or before it. Otherwise it
# passes skip-github-release, and the run of a later commit tags the release.
# Writes skip-github-release=true or false to $GITHUB_OUTPUT, and a summary to
# $GITHUB_STEP_SUMMARY. Run in a clone that holds the history of <sha>.
# Usage: pick-release-tag-mode.sh <owner/repo> <sha>
# Env: GH_TOKEN, a token that reads pull requests;
#      GITHUB_OUTPUT and GITHUB_STEP_SUMMARY, the step's files (unset: not written).
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "usage: pick-release-tag-mode.sh <owner/repo> <sha>" >&2
  exit 2
fi

repo=$1
sha=$2

newest=$(gh pr list --repo "$repo" --state merged --label 'autorelease: pending' \
  --json number,mergeCommit,mergedAt < /dev/null |
  jq -c 'sort_by(.mergedAt) | last // empty')

skip=true
note="no merged release PR waits for a tag"

if [ -n "$newest" ]; then
  number=$(jq -r .number <<< "$newest")
  merge=$(jq -r .mergeCommit.oid <<< "$newest")

  if [ "$merge" = "$sha" ]; then
    skip=false
    note="release PR #$number merged at the tested commit $sha; this run tags it"
  elif git merge-base --is-ancestor "$merge" "$sha" 2> /dev/null; then
    skip=false
    note="release PR #$number merged at $merge, before the tested commit $sha; this run tags $merge and the package holds $sha"
  else
    note="release PR #$number merged at $merge, which the tested commit $sha does not contain; a later run tags it"
  fi
fi

echo "$note"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "skip-github-release=$skip" >> "$GITHUB_OUTPUT"
fi

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  echo "$note" >> "$GITHUB_STEP_SUMMARY"
fi
