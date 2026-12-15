# Writing skill-gate rules

Add rules to `.claude/skill-gate.json` when a repo needs rules of its own. Before you edit the file,
stop repo-sync from delivering it. Edit the
[shared source](../../sync/src/skill-gate/skill-gate.json) to change the rules for every repo that
still receives them.

## The shared rules

1. If the repo is excluded from the `skill-gate-rules` entry in the
   [manifest](../../sync/manifest.json), leave its sync settings alone. Otherwise, add
   `skill-gate-rules` to the repo's `skip` list. Repo-sync can overwrite local rules until the
   opt-out takes effect. For a centrally managed repo, edit `sync/repos.json` in tools. For a
   caller-managed repo, edit the comma-separated `skip` input in the receiving repo's
   `.github/workflows/repo-sync.yml`.
2. If you changed `skip`, get the owner's approval to merge the change. For central sync, wait for
   a Main run on the tools repo's `main` branch to finish and trigger sync. Central sync picks a
   passing Main run. For caller-managed sync, merge the workflow change to `main` to start sync with the new
   input. Wait for sync to finish with the new settings. Even if you left the settings alone,
   check for open sync pull requests that still change `.claude/skill-gate.json`. Merging an
   older sync pull request can overwrite local rules even after you opt out. If you find an
   open sync pull request that changes the file, start a fresh sync from `main` and check again. If
   the pull request still changes the file, ask the owner to close or update it before you edit the
   rules. See
   [Repo sync](../architecture/repo-sync.md).
3. Keep the shared rules in `.claude/skill-gate.json` and add the repo's own rules there. When the
   shared rules change, copy the changes by hand.
4. After you add, remove, or rename a gated tool, run `bunx agent-hooks init` from the repo root
   with the hook stub installed. The `PreToolUse` matchers select which calls run the hook. The hook
   reads `.claude/skill-gate.json` when it runs. If a write fails, the command can leave only one
   settings file updated. Restore any unreadable settings file from a valid copy. Fix reported
   errors and retry. Check the matcher in each settings file (`.claude/settings.json` and
   `.codex/hooks.json`) for the changed tool names. If the repo uses Codex, ask the owner to trust
   changed hooks with `/hooks`. See
   [Agent hooks installation](../../packages/agent-hooks/README.md#install).
