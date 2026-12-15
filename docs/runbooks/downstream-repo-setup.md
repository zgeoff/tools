# Setting up a downstream repo

Set up a repository to receive shared files from tools through
[repo sync](../architecture/repo-sync.md). With the owner, choose whether tools runs sync centrally
or the receiving repo runs its own caller workflow. Install the App and land the review config
before you enable either path.

## Start the first sync

1. The repo-sync GitHub App gains write access to the receiving repo. Ask the owner to install the
   App or add the repo to an existing installation.
2. If the review config lands late, noslop reviews the first sync pull request without the shared
   rules for synced files. In a separate pull request, add `review.json` at the repo root to extend
   `github:zgeoff/noslop-config`. Get the owner's approval to merge it. Check that the file is on
   the default branch. See the [shared noslop config](https://github.com/zgeoff/noslop-config).
3. With auto-merge enabled, GitHub can merge the sync pull request as soon as its required checks
   pass. Ask the owner to confirm the required checks and allow squash merges and auto-merge. If the
   owner wants to review the first delivery before it merges, enable auto-merge after that pull
   request lands.
4. If the repo has skills of its own, commit them as `project-<name>` under `.agents/skills/` and
   link `.claude/skills` to `../.agents/skills`. Leave shared skills to the owner or the job that
   installs them. See the
   [shared skills decision](../decisions/0007-agents-install-the-shared-skills.md).
5. Central sync can start as soon as the registration lands. Finish the steps above before you
   register the repo in tools' [sync registry](../../sync/repos.json).

   - For central sync, set `central: true` and set `include` and `skip` in the registry. Get the
     owner's approval to merge the registration. When the tools `Main` push run completes, GitHub
     starts [Sync](../../.github/workflows/sync.yml). To receive files, you need the App secrets in
     tools' `repo-sync` environment and a
     [passing commit with central sync](../architecture/passing-main-runs.md#the-sync-commit).
   - For caller-managed sync, set `central: false` and record the caller's `include` and `skip` in
     the registry. Get the owner's approval to merge the registration before the caller. Set both
     inputs in the [caller workflow](../../sync/src/repo-sync.yml) as needed. Ask the owner to
     provision the receiving repo's `REPO_SYNC_APP_CLIENT_ID` and `REPO_SYNC_APP_PRIVATE_KEY`
     secrets. Pin the caller to the
     [latest passing tools commit](../architecture/passing-main-runs.md#the-sync-commit). Get the
     owner's approval to merge the caller at `.github/workflows/repo-sync.yml` on `main`, which
     starts its first run.

6. A failed caller run can open a pull request with some entries missing and set it to auto-merge.
   Check the run log for missing entries even if the pull request has merged. If a local workflow
   blocks delivery, move its jobs to another file or skip the entry where the repo manages its
   entries. Land the fix before you retry. For central sync, dispatch `sync.yml` in tools with
   `repos` set to `zgeoff/<repo>`. For caller-managed sync, dispatch `repo-sync.yml` from the
   receiving repo's `main`. See
   [how sync handles existing files](../architecture/repo-sync.md#existing-files).

## Enable agent hooks

1. Add `hook-start` to `include` where the repo manages its entries. Wait for the start-up stub to
   land before you set up the hooks.
2. Before enabling the hooks, check that the required skills are installed and the repo has its
   skill-gate rules. For a repo that owns its rules, follow
   [Writing skill-gate rules](../guides/skill-gate-rules.md).
3. Init can update one set of hook settings before a write fails. Follow the
   [agent hooks install steps](../../packages/agent-hooks/README.md#install). If init reports a
   write failure, fix it and rerun init before you land the settings. If the owner uses Codex, ask
   them to review and trust the Codex hooks with `/hooks`.

## Move to the shared checks workflow

1. The replacement can run different checks if you leave the settings in repo variables. Land the
   settings in `.github/ci.yml` before you switch workflows. Move `BUN_CHECK_SCRIPTS` to the
   `scripts` list, `NODE_VERSION` to `node-version`, and `BUN_CHECK_TIMEOUT_MINUTES` to
   `timeout-minutes`. Move only the variables the repo sets.
2. Both entries deliver the same workflow path. Replace `workflow-bun-pr` with `workflow-pr` in one
   change where the repo manages its entries. Check that a pull request under the delivered workflow
   reports the required `pr / checks` check.
3. Removing the old variables early can change checks on branches that still use the old workflow.
   Remove them after the replacement lands and passes on a pull request.

## Enable the knip runner

1. Add `knip-runner` to `include` where the repo manages its entries. Wait for `scripts/run-knip.sh`
   to land so the dead-code check has a script to call.
2. Switch the root `deadcode` script to the runner and keep its arguments. Check it in a worktree
   nested under another checkout, where plain knip can pick up the outer checkout's TypeScript
   config.

## Take the chex baseline

1. Before you remove the old push hook jobs, move any checks that would disappear into required CI.
   Use the [chex install steps](../../packages/chex/README.md#install).
2. Lefthook refuses to run `pre-push` with both `parallel` and the baseline's `piped` setting.
   Remove `parallel` and duplicate jobs. Keep the repo-specific checks that belong on every push.
3. Repo-sync can delete retired scripts that the repo still calls. In a caller-managed repo, keep
   `pre-push-baseline` in the caller's `skip` until you remove those calls and the old hook's
   `extends` entry. Before you enable central sync, remove those references because you can list
   only current entries in the registry. See
   [Retired copies](../architecture/repo-sync.md#retired-copies).
