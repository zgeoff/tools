#!/usr/bin/env bash
# Lints the pull request's title with commitlint and the shared rules of @zgeoff/commitlint-config.
# It installs both into the runner's temp folder, so the repo needs no install. A squash merge
# makes the title the commit subject, so the rules are the ones that chex commits applies.
# When the plain title passes, it lints the title with the ` (#<number>)` that a squash merge adds,
# so commitlint's own rules decide which subjects, such as a revert, have no length limit.
# Usage: lint-pr-title.sh
# Env: PR_TITLE; PR_NUMBER; COMMITLINT_CLI and COMMITLINT_CONFIG, the pinned packages; RUNNER_TEMP.
set -euo pipefail

if [[ ! "${PR_NUMBER:-}" =~ ^[0-9]+$ ]]; then
  echo "PR_NUMBER must be the pull request's number, all digits; got \"${PR_NUMBER:-}\"." >&2
  exit 1
fi

folder="$RUNNER_TEMP/commitlint"

mkdir -p "$folder"

(cd "$folder" && npm install --no-save --ignore-scripts --no-audit --no-fund "$COMMITLINT_CLI" "$COMMITLINT_CONFIG")

echo "export default { extends: ['@zgeoff/commitlint-config'] };" > "$folder/commitlint.config.mjs"

lint() {
  printf '%s' "$1" | "$folder/node_modules/.bin/commitlint" --config "$folder/commitlint.config.mjs" --color=false
}

if ! lint "$PR_TITLE"; then
  echo 'Rename the PR title to a Conventional Commit in the imperative mood, such as "fix(api): retry a refused upload".' >&2
  exit 1
fi

# The plain title is clean, so a failure here is nearly always the length. commitlint also skips a
# bare version such as 1.2.3 but not the same title with a suffix, and its own output names that rule.
suffix=" (#$PR_NUMBER)"

if ! lint "$PR_TITLE$suffix"; then
  echo "A squash merge adds \"$suffix\" to the title, and the result fails the rules above. Keep the title to $((72 - ${#suffix})) characters or fewer." >&2
  exit 1
fi
