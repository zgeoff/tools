# Writing skill-gate rules

Add rules to `.claude/skill-gate.json` when a repo needs rules of its own. Stop repo-sync from
delivering the file before you edit it. Edit the
[shared source](../../sync/src/skill-gate/skill-gate.json) to change the rules for every repo that
still receives them.

## The shared rules

1. Repo-sync can overwrite local rules until the opt-out takes effect. If the `skill-gate-rules`
   entry in the [manifest](../../sync/manifest.json) excludes the repo from receiving the file,
   leave its sync settings alone. Otherwise, add `skill-gate-rules` to the repo's `skip` list. For a
   centrally managed repo, edit `sync/repos.json` in tools. For a caller-managed repo, edit the
   comma-separated `skip` input in the receiving repo's `.github/workflows/repo-sync.yml`.
2. Even after you opt out, merging an older sync pull request can overwrite local rules. If you
   changed `skip`, get the owner's approval to merge the change. For central sync, wait for a Main
   run on the tools repo's `main` branch to finish and trigger sync. Central sync picks a passing
   Main run. For caller-managed sync, merge the workflow change to `main` to start sync with the new
   input. Wait for sync to finish with the new settings. Check for open sync pull requests that
   still change `.claude/skill-gate.json`, even if you left the settings alone. If you find one,
   start a fresh sync from `main` and check again. If the pull request still changes the file, ask
   the owner to close or update it before you edit the rules. See
   [Repo sync](../architecture/repo-sync.md).
3. Keep the shared rules in `.claude/skill-gate.json` and add the repo's own rules there. Copy later
   changes to the shared rules by hand.
4. Until you refresh the hook settings, the hook can miss calls to newly gated tools. A failed write
   can leave only one harness updated. After you add, remove, or rename a gated tool, run
   `bunx agent-hooks init` from the repo root with the hook stub installed. Fix any reported error.
   If a settings file is unreadable, restore its last valid contents. Rerun the command and check
   that both settings files reflect the rules. If the repo uses Codex, ask the owner to trust
   changed hooks with `/hooks`. See
   [Agent hooks installation](../../packages/agent-hooks/README.md#install).
