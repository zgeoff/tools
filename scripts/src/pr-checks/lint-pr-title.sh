#!/usr/bin/env bash
# Lints the pull request's title with commitlint and the shared rules of @zgeoff/commitlint-config.
# It installs both into the runner's temp folder, so the repo needs no install. A squash merge
# makes the title the commit subject, so the rules are the ones that chex commits applies.
# Usage: lint-pr-title.sh
# It also checks that the title plus the ` (#<number>)` a squash merge adds fits the 72 characters that
# commitlint allows.
# Env: PR_TITLE; PR_NUMBER; COMMITLINT_CLI and COMMITLINT_CONFIG, the pinned packages; RUNNER_TEMP.
set -euo pipefail

folder="$RUNNER_TEMP/commitlint"

mkdir -p "$folder"

(cd "$folder" && npm install --no-save --ignore-scripts --no-audit --no-fund "$COMMITLINT_CLI" "$COMMITLINT_CONFIG")

echo "export default { extends: ['@zgeoff/commitlint-config'] };" > "$folder/commitlint.config.mjs"

status=0

if ! printf '%s' "$PR_TITLE" | "$folder/node_modules/.bin/commitlint" --config "$folder/commitlint.config.mjs" --color=false; then
  echo 'Rename the PR title to a Conventional Commit in the imperative mood, such as "fix(api): retry a refused upload".' >&2
  status=1
fi

# Counts characters, not bytes, whatever the runner's locale: deleting the UTF-8 continuation bytes
# leaves one byte per character.
title_length=$(printf '%s' "$PR_TITLE" | LC_ALL=C tr -d '\200-\277' | wc -c)
title_length=$((title_length))
suffix=" (#$PR_NUMBER)"
subject_length=$((title_length + ${#suffix}))

# A title over 72 characters is commitlint's to report, so it gets no second error here.
if ((title_length <= 72 && subject_length > 72)); then
  echo "the title is $title_length characters, and a squash merge adds \"$suffix\", which makes $subject_length; keep the title to $((72 - ${#suffix})) or fewer" >&2
  status=1
fi

exit "$status"
