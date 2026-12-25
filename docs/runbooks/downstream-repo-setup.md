# Setting up a downstream repo

Set up a repository to receive shared files from tools through
[repo sync](../architecture/repo-sync.md). With the owner, choose whether tools runs sync centrally
or the receiving repo runs its own caller workflow. Install the GitHub App and merge the review
config before you enable either path.

## Start the first sync

1. Ask the owner to grant the repo-sync GitHub App write access to the receiving repo. Have them
   install the App or add the repo to an existing installation.
2. In a separate pull request, add `review.json` at the repo root to extend
   `github:zgeoff/noslop-config`. Get the owner's approval to merge the pull request. Check that the
   file is on the default branch before the first sync so noslop uses the shared rules to review
   synced files. See the [shared noslop config](https://github.com/zgeoff/noslop-config).
3. Ask the owner to confirm the required checks and allow squash merges and auto-merge. GitHub can
   auto-merge the sync pull request once the required checks pass. If the owner wants to review the
   first delivery before it merges, enable auto-merge after that pull request lands.
4. If the repo has skills of its own, commit them as `project-<name>` under `.agents/skills/` and
   link `.claude/skills` to `../.agents/skills`. Leave shared skills to the owner or the job that
   installs them. See the
   [shared skills decision](../decisions/0007-agents-install-the-shared-skills.md).
5. Finish the setup for the first delivery before you register the repo in tools'
   [sync registry](../../sync/repos.json). Central sync can start as soon as the registration lands.

   - For central sync, set `central: true` and set `include` and `skip` in the registry. Get the
     owner's approval to merge the registration. GitHub starts
     [Sync](../../.github/workflows/sync.yml) after a tools `Main` push run finishes, even if that
     run fails. To deliver files, you need the App secrets in tools' `repo-sync` environment and a
     [passing commit with central sync](../architecture/passing-main-runs.md#the-sync-commit). When
     you include `workflow-audit-fix`, ask the owner to set up the receiving repo's `repo-sync`
     environment too, as in the next bullet, because audit fix reads the App secrets there.
   - For caller-managed sync, set `central: false` and record the caller's `include` and `skip` in
     the registry only for entries in the current manifest. Get the owner's approval, then merge the
     registration before you merge the caller. Set both inputs in the
     [caller workflow](../../sync/src/repo-sync.yml) as needed. Ask the owner to create an
     environment named `repo-sync` in the receiving repo, restrict it to the branch `main`, and set
     the `REPO_SYNC_APP_CLIENT_ID` and `REPO_SYNC_APP_PRIVATE_KEY` secrets there for write access.
     Never set them as repository secrets, because a workflow on any branch can read those. Pin the
     caller to the
     [latest passing tools commit](../architecture/passing-main-runs.md#the-sync-commit). Get the
     owner's approval to merge `.github/workflows/repo-sync.yml` on `main`. The caller runs for the
     first time when you merge it.

6. Check the run log for missing entries even if the pull request has merged. The caller can open a
   pull request with missing entries and enable auto-merge even when the run fails. If a local
   workflow blocks delivery, move its jobs to another file or skip the entry where you configure
   sync for the repo. Land the fix before you retry. For central sync, dispatch `sync.yml` in tools
   with `repos` set to `zgeoff/<repo>`. For caller-managed sync, dispatch `repo-sync.yml` from the
   receiving repo's `main`. See
   [how sync handles existing files](../architecture/repo-sync.md#existing-files).

## Enable agent hooks

1. Add `hook-start` to `include` where you configure sync for the repo. Wait for the start-up stub
   to land before you set up the hooks.
2. Before enabling the hooks, check that the required skills are installed and the repo has its
   skill-gate rules. For a repo that owns its rules, follow
   [Writing skill-gate rules](../guides/skill-gate-rules.md).
3. Follow the [agent hooks install steps](../../packages/agent-hooks/README.md#install). If init
   reports a write failure, fix it and rerun init before you land the settings. Init can update one
   set of hook settings before a write fails. If the owner uses Codex, ask them to review and trust
   the Codex hooks with `/hooks`.

## Enable shared checks

Add `workflow-pr` to `include` where you configure sync. On a pull request that uses the delivered
workflow, look for the required `pr / checks` check.

## Enable the knip runner

1. Add `knip-runner` to `include` where you configure sync for the repo. Wait for
   `scripts/run-knip.sh` to land.
2. Switch the root `deadcode` script to the runner and keep its arguments. Test the script in a
   worktree nested under another checkout, where plain knip can pick up the outer checkout's
   TypeScript config.

## Take the chex baseline

Use the [chex install steps](../../packages/chex/README.md#install).
