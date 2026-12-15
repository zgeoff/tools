#!/usr/bin/env bash
# Merges the open release PR once every check on its head commit has passed,
# and leaves it open when the checks outlast the wait.
# No branch protection enforces the release PR's checks, so this script waits
# for them. It reads the head commit from the branch ref, not the PR, on each
# poll: the release job pushes a sync commit just before this runs, and the PR
# can still name the old head, whose checks already passed. A head with no
# checks yet counts as pending, because GitHub starts them a few seconds after
# the push. A check that a ruleset on the base branch requires counts as
# pending until it passes: GitHub creates a reusable workflow's checks only
# when the called workflow starts, after the caller's own jobs have passed.
# The merge names the checked commit, so a later push can't slip in. A check
# that fails, or a PR that GitHub reports as unmergeable (conflicts, or blocked
# by required checks or the branch policy), leaves the PR open with a warning
# that names the reason, and the run stays green: the next push run tries
# again. A failed API call still fails the step.
# After a merge, it writes merged=true to $GITHUB_OUTPUT. Nothing tags the
# merge in the same run: the push run of the merge tags it.
# Usage: merge-release-prs.sh <owner/repo> [<release branch>]
#        (default branch: release-please--branches--main)
# Env: CHECKS_TIMEOUT_MINUTES, the whole minutes to wait for the checks
#      (default 15);
#      POLL_INTERVAL, the seconds between polls (default 10);
#      GITHUB_OUTPUT, the step's output file (unset: no output).
set -euo pipefail

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
  echo "usage: merge-release-prs.sh <owner/repo> [<release branch>]" >&2
  exit 2
fi

repo=$1
branch=${2:-release-please--branches--main}
timeout=$((${CHECKS_TIMEOUT_MINUTES:-15} * 60))
interval=${POLL_INTERVAL:-10}

# Leaves the release PR open with a warning, and exits green, so the run
# fails only over its own work; the next push run tries the merge again.
leave_open() {
  echo "::warning::release PR #$pr: $1; leaving it open for the next push run"
  exit 0
}

# Prints each check that a ruleset on the base branch requires, one per line.
# Every page, because the rules API pages its results.
read_required() {
  gh api --paginate "repos/$repo/rules/branches/$base" |
    jq -r '.[] | select(.type == "required_status_checks")
      | .parameters.required_status_checks[]?.context'
}

listed=$(gh pr list --repo "$repo" --head "$branch" \
  --json number,baseRefName | jq -c '.[0] // empty')
if [ -z "$listed" ]; then
  echo "no open release PR"
  exit 0
fi
pr=$(jq -r .number <<< "$listed")
base=$(jq -r '.baseRefName // "main"' <<< "$listed")

# One query returns the branch head and the checks on it, so the two always
# match. It reads the same status rollup as `gh pr checks`: check runs from
# GitHub Actions and other apps, and commit statuses from services that use
# the older statuses API.
# shellcheck disable=SC2016 # GraphQL variables, not shell ones
query='query($owner: String!, $name: String!, $ref: String!) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: $ref) {
      target {
        oid
        ... on Commit {
          statusCheckRollup {
            contexts(first: 100) {
              nodes {
                __typename
                ... on CheckRun { name status conclusion checkSuite { databaseId app { slug } } }
                ... on StatusContext { context state }
              }
            }
          }
        }
      }
    }
  }
}'
# Prints the head commit, then one line per check: pass:<name>,
# pending:<name> or fail:<name>, plus an "actions" line per GitHub Actions
# check. A head with no checks yet has a null rollup and prints no lines. A
# branch that is gone prints an empty head. An edit of the PR cancels the
# push's run of a workflow and starts another on the same head, so a cancelled
# check does not count when a later check suite of the same app holds a check
# of the same name. The script cannot tell two workflows apart, so a cancelled
# check of one workflow is dropped too when a later run of another workflow
# holds a check of that name.
# The query reads no workflow run: the release App has no Actions permission.
# shellcheck disable=SC2016 # jq variables, not shell ones
filter='.data.repository.ref.target
  | (.oid // ""),
    ((.statusCheckRollup.contexts.nodes // []) as $nodes | $nodes[]
      | select(
          (.__typename == "CheckRun" and .conclusion == "CANCELLED"
            and (. as $run | any($nodes[];
              .__typename == "CheckRun" and .name == $run.name
              and $run.checkSuite.app.slug != null
              and .checkSuite.app.slug == $run.checkSuite.app.slug
              and $run.checkSuite.databaseId != null and .checkSuite.databaseId != null
              and .checkSuite.databaseId > $run.checkSuite.databaseId)))
          | not)
      | if .__typename == "CheckRun" then
          (if .checkSuite.app.slug == "github-actions" then "actions" else empty end),
          if .status != "COMPLETED" then "pending:" + .name
          elif (.conclusion | IN("SUCCESS", "NEUTRAL", "SKIPPED")) then "pass:" + .name
          else "fail:" + .name end
        elif (.state | IN("PENDING", "EXPECTED")) then "pending:" + .context
        elif .state == "SUCCESS" then "pass:" + .context
        else "fail:" + .context end)'

# The clock is a command, not $SECONDS, so a test can set the time.
now() { date +%s; }
deadline=$(($(now) + timeout))
sha=unknown
while :; do
  head=$(gh api graphql -f owner="${repo%%/*}" -f name="${repo#*/}" \
    -f ref="refs/heads/$branch" -f query="$query" | jq -r "$filter")
  # Expansions and here-strings, not pipes: under pipefail, a reader that
  # exits early, like head or grep -q, can fail the pipe with SIGPIPE.
  sha=${head%%$'\n'*}
  states=${head#"$sha"}
  states=${states#$'\n'}
  # A person can merge or close the release PR and delete its branch during
  # the wait, which is no failure of this run.
  if [ -z "$sha" ]; then
    gone=$(gh pr view "$pr" --repo "$repo" --json state | jq -r .state)
    if [ "$gone" = MERGED ]; then
      echo "release PR #$pr is already merged; the run of its merge commit tags it"
      exit 0
    fi
    if [ "$gone" = CLOSED ]; then
      echo "release PR #$pr was closed during the wait"
      exit 0
    fi
    echo "release PR #$pr: its branch $branch is gone" >&2
    exit 1
  fi
  failed=$(sed -n 's/^fail://p' <<< "$states" | awk 'NR > 1 { printf ", " } { printf "%s", $0 }')
  if [ -n "$failed" ]; then
    leave_open "failing checks on $sha: $failed"
  fi
  # Other apps' checks, such as a review bot's status, can pass before
  # GitHub Actions creates this repo's own checks, so wait for those too.
  if grep -qx actions <<< "$states" && ! grep -q '^pending:' <<< "$states"; then
    required=$(read_required)
    missing=$(grep -vxF -f <(sed -n 's/^pass://p' <<< "$states") <<< "$required" || true)
    if [ -z "$missing" ]; then
      break
    fi
  fi
  # Checks that outlast the wait leave the PR open, and the run stays green.
  # Auto-merge waits only for the checks a ruleset requires, so it turns on
  # only when GitHub Actions has created its checks and the base branch's
  # rules require every pending one; otherwise GitHub could merge before a
  # check passes, and the next push to main runs this wait again.
  if [ "$(now)" -ge "$deadline" ]; then
    view=$(gh pr view "$pr" --repo "$repo" --json baseRefName)
    base=$(jq -r .baseRefName <<< "$view")
    required=$(read_required)
    unrequired=$(sed -n 's/^pending://p' <<< "$states" |
      REQUIRED=$required awk 'BEGIN { split(ENVIRON["REQUIRED"], names, "\n"); for (i in names) known[names[i]] = 1 }
        !($0 in known) { print $0 == "" ? "(unknown)" : $0 }')
    if ! grep -qx actions <<< "$states" || [ -n "$unrequired" ]; then
      echo "release PR #$pr checks on $sha did not finish within ${timeout}s; a ruleset on $base does not require every pending check, so the next push to $base merges it"
      exit 0
    fi
    echo "release PR #$pr checks on $sha did not finish within ${timeout}s; turning on auto-merge"
    if ! gh pr merge "$pr" --repo "$repo" --auto --squash --match-head-commit "$sha"; then
      echo "release PR #$pr: auto-merge did not turn on; the next push to $base merges it" >&2
    fi
    exit 0
  fi
  sleep "$interval"
done

# Mergeability is recomputed asynchronously after a push, so poll until it
# settles. A MERGEABLE read can be stale ("Base branch was modified" from the
# merge mutation, or a policy block that lifts once GitHub counts the checks),
# so the merge itself retries inside the same loop. A merge that fails with
# "Merge already in progress" can still land, and a person can merge the PR
# during the wait; a merged PR reads UNKNOWN for good, and the run of its
# merge commit tags it.
# A PR that GitHub still reports as unmergeable when the polls end, with
# conflicts, blocked by required checks or the branch policy, or moved by
# another push, stays open
# with a warning that names the reason: another PR's state never fails this
# run. Any other merge failure, such as an API error, fails the step.
reason=
merge_error=
for _ in $(seq 1 12); do
  view=$(gh pr view "$pr" --repo "$repo" --json mergeable,mergeStateStatus,state)
  if [ "$(jq -r .state <<< "$view")" = MERGED ]; then
    echo "release PR #$pr is already merged; the run of its merge commit tags it"
    exit 0
  fi
  state=$(jq -r .mergeable <<< "$view")
  if [ "$state" = "CONFLICTING" ]; then
    leave_open "GitHub reports it has conflicts"
  fi
  if [ "$state" = "MERGEABLE" ]; then
    if merge_error=$(gh pr merge "$pr" --repo "$repo" --squash --match-head-commit "$sha" 2>&1); then
      [ -z "$merge_error" ] || echo "$merge_error" >&2
      echo "merged release PR #$pr at $sha"
      echo "merged=true" >> "${GITHUB_OUTPUT:-/dev/null}"
      exit 0
    fi
    echo "$merge_error" >&2
    # Only the last failure counts, so a later API error is not hidden.
    reason=
    if grep -qi 'not mergeable' <<< "$merge_error"; then
      reason="GitHub reports it not mergeable ($(jq -r .mergeStateStatus <<< "$view" | tr '[:upper:]' '[:lower:]')): ${merge_error//$'\n'/ }"
    elif grep -qiE '(head|base) branch was modified' <<< "$merge_error"; then
      reason="the release branch moved during the merge: ${merge_error//$'\n'/ }"
    fi
  fi
  sleep "$((interval < 5 ? interval : 5))"
done

if [ -n "$reason" ]; then
  leave_open "$reason"
fi
if [ -n "$merge_error" ]; then
  echo "release PR #$pr: the merge failed" >&2
  exit 1
fi
leave_open "GitHub never settled whether it is mergeable"
