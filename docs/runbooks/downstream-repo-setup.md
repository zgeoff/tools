# Setting up a downstream repo

A downstream repo takes the files tools shares through [repo sync](../architecture/repo-sync.md).
Wire the repo up once, then opt in to each opt-in entry it runs. The agent hooks and the knip runner
need changes in the repo beyond the `include` line, which repo-sync never makes.

## Wiring up a downstream repo

The merge of the repo-sync stub in step 5 starts the repo's first sync, so do the other steps first.

1. Add the config of [noslop](https://github.com/zgeoff/noslop), the review bot, as `review.json` at
   the repo root, and merge it in a pull request of its own:

   ```json
   { "extends": "github:zgeoff/noslop-config" }
   ```

   noslop reviews a pull request under the config on `main`. It counts a file that the config's
   `synced` globs match as code the pull request did not write, so you can defer most findings there
   to an issue in the repo that owns the file.
   [Answer a finding](https://github.com/zgeoff/noslop/blob/main/docs/guides/answer-a-finding.md)
   lists the findings that never take `deferred`. Without this file on `main`, no finding in the
   first sync pull request can be deferred. To mark more synced files, add a `synced` list of path
   globs, such as `["scripts/shared/**"]`, to `review.json`. noslop appends it to the globs the
   shared config lists.

   ```sh
   gh api repos/zgeoff/<repo>/contents/review.json --jq .path
   ```

   Expect: `review.json`.

2. Install the repo-sync GitHub App on the repo. Set the `REPO_SYNC_APP_CLIENT_ID` and
   `REPO_SYNC_APP_PRIVATE_KEY` repo secrets from the `repo-sync-github-app` item in the `agents`
   1Password vault:

   ```sh
   gh secret set REPO_SYNC_APP_CLIENT_ID -R zgeoff/<repo> --body "$(op read 'op://agents/repo-sync-github-app/client-id')"
   op read 'op://agents/repo-sync-github-app/private-key' | gh secret set REPO_SYNC_APP_PRIVATE_KEY -R zgeoff/<repo>
   ```

   Expect: `gh secret list -R zgeoff/<repo>` lists both names.

3. Allow auto-merge in the repo, so a sync pull request merges on green checks:

   ```sh
   gh api -X PATCH repos/zgeoff/<repo> -F allow_auto_merge=true --jq .allow_auto_merge
   ```

   Expect: `true`.

4. Keep the repo's skills in `.agents/skills/`, and link `.claude/skills` to it, so Codex and Claude
   Code read the same files. Run this at the repo root, and merge the link:

   ```sh
   mkdir -p .agents/skills .claude && ln -s ../.agents/skills .claude/skills && git add .claude/skills
   ```

   Expect: `git ls-files -s .claude/skills` prints mode `120000`.

5. Copy [`repo-sync.yml`](../../sync/src/repo-sync.yml) to `.github/workflows/repo-sync.yml`. Pin
   its `uses:` line to the newest commit on tools' `main` with a passing `Main` workflow run.
   Run this command to print the commit ID.

   ```sh
   gh api -X GET repos/zgeoff/tools/actions/workflows/main.yml/runs -f branch=main -f event=push -f status=success -f per_page=1 --jq '.workflow_runs[0].head_sha'
   ```

   Replace `@main` on the `uses:` line with `@<commit> # main`, where `<commit>` is the printed
   commit. Add the repo to [`sync/repos.json`](../../sync/repos.json) in tools, with
   `central: false` and the stub's `include` and `skip`, and merge that first: the sync dispatch
   reaches only the repos it lists. Merge the stub. Expect one sync pull request that carries every
   entry the repo is behind on. If none opens, start the sync with
   `gh workflow run repo-sync.yml -R zgeoff/<repo>`. From then on, each merge to `main` of tools
   that changes a synced file opens a sync pull request, or updates the one that is open.

## Opting in to Renovate

1. Install the shared Renovate GitHub App on the repo. Add
   `"extends": ["github>zgeoff/tools"]` to the root `renovate.json`.
2. In `bunfig.toml`, set `minimumReleaseAge = 604800` under `[install]` to match Renovate's
   seven-day wait. Add the full name of each registry package in `bun.lock` from the
   [first-party scopes](../../packages/chex/src/dependency-gates/first-party-scopes.ts) to
   `minimumReleaseAgeExcludes` so you can install updates as soon as they're published.

## Opting in to the agent hooks

A repo opts in to the `hook-start` entry in five steps, plus a sixth for a repo that uses Codex.
`agent-hooks init` refuses to run until the stub exists, so the stub arrives first:

1. Add `hook-start` to `include` in `.github/workflows/repo-sync.yml`.
2. Dispatch repo-sync with `gh workflow run repo-sync.yml -R zgeoff/<repo>`, and merge its pull
   request. Expect the default branch to hold `.claude/hooks/start.ts`.
3. Run `bun add -d @zgeoff/agent-hooks` at the repo root. Expect `bun.lock` to list the package.
4. Check that the default branch holds `.claude/skill-gate.json`, which a new repo takes from
   repo-sync. For gates of the repo's own, follow
   [The shared rules](../guides/skill-gate-rules.md#the-shared-rules).
5. Run `bunx agent-hooks init` at the repo root. Expect
   `agent-hooks init wrote .claude/settings.json and .codex/hooks.json`.
6. For a repo that also uses Codex, trust the hook definitions in the Codex CLI with `/hooks`.

## Moving to the shared checks workflow

A repo that lists `workflow-bun-pr` in `include` moves to the `pr.yml` that calls the shared
`checks` and `pr-gate` workflows. The old `pr.yml` forwards the repo variables `BUN_CHECK_SCRIPTS`,
`NODE_VERSION` and `BUN_CHECK_TIMEOUT_MINUTES` to `bun-checks.yml`. The new one reads none of them:
it takes the same settings from `.github/ci.yml`. List one entry only, never both, not even for one
run. A repo-sync pin older than the refusal copies both entries, and the later one wins.

1. In `.github/ci.yml`, move each variable the repo sets. Write `BUN_CHECK_SCRIPTS` as the `scripts`
   list, `NODE_VERSION` as `node-version`, and `BUN_CHECK_TIMEOUT_MINUTES` as `timeout-minutes`. A
   repo that sets none of them skips this step. Merge this change first, because the new `pr.yml`
   would otherwise run the standard script list, with no Node and a 20-minute limit.
2. Replace `workflow-bun-pr` with `workflow-pr` in `include` in `.github/workflows/repo-sync.yml`,
   and merge that pull request into the default branch. A dispatch runs the stub on the default
   branch, so a dispatch before the merge still runs the old `include`.
3. Dispatch repo-sync with `gh workflow run repo-sync.yml -R zgeoff/<repo>`, and merge its pull
   request. Expect `.github/workflows/pr.yml` to call `checks.yml` and `pr-gate.yml`.
4. Delete the three repo variables once the new `pr.yml` is merged and green.

## Opting in to the knip runner

knip run in a worktree inside another checkout, such as `<clone>/.worktrees/<branch>`, where
`<clone>` is the outer checkout and `<branch>` the worktree's branch, reads the outer checkout's
`tsconfig.json`. When that file extends a package the outer checkout has not installed, knip fails
with `File '<package>/tsconfig.json' not found`, where `<package>` is the package in its `extends`
field. The `knip-runner` entry delivers `scripts/run-knip.sh`, which runs knip so that it reads the
repo's own `tsconfig.json`. The runner needs a `tsconfig.json` at the repo root, and it analyses the
whole repo, so only the root `package.json` calls it. knip reads a relative path given to
`--reporter`, `--cache-location` or `--directory` from the `scripts/` folder, so give each of these
an absolute path. A repo opts in with one pull request that makes three changes:

1. Add `knip-runner` to `include` in `.github/workflows/repo-sync.yml`.
2. Copy [`run-knip.sh`](../../sync/src/deadcode/run-knip.sh) to `scripts/run-knip.sh` with its mode,
   as in `install -m 0755 <tools>/sync/src/deadcode/run-knip.sh scripts/run-knip.sh`, where
   `<tools>` is a checkout of tools at the newest commit on `main` whose `Main` run passed. Expect
   `git ls-files -s scripts/run-knip.sh` to show `100755` once you stage it. If it shows `100644`,
   run `git update-index --chmod=+x scripts/run-knip.sh`.
3. In `package.json`, replace each `knip` command in the `deadcode` script with
   `bash scripts/run-knip.sh`, and keep its arguments, as in
   `bash scripts/run-knip.sh --production`. Expect `bun run deadcode` to pass in a worktree under
   `.worktrees/`.

The merge changes the stub, so repo-sync runs on the newest green commit of tools. The copy matches
that commit's file in content and mode, so the run commits nothing for the entry, as
[Delivery](../architecture/repo-sync.md) describes.

## Taking the baseline from chex

A repo that installs [`@zgeoff/chex`](../../packages/chex/README.md) takes the
pre-push baseline with one `extends` line. The baseline runs
its jobs one at a time, so a push fits a 2 GiB host:

1. Run `bun add -d @zgeoff/chex @zgeoff/rig @zgeoff/diet @commitlint/cli @zgeoff/commitlint-config`
   at the repo root. Expect `bun.lock` to list the five packages.
2. Run `bun x --no-install chex init` at the repo root. Expect
   `chex init: lefthook.yml extends node_modules/@zgeoff/chex/lefthook.yml`, then
   `chex init: lefthook.yml runs chex-baseline first in pre-commit and pre-push, which fails when node_modules/@zgeoff/chex/lefthook.yml is missing`,
   and, for a repo with no `check:docs` script,
   `chex init: package.json runs "chex prose length links readmes skill" as check:docs`. `chex init`
   adds the chex baseline to an `extends` list in block form or in one-line brackets, such as
   `extends: [.lefthook/local.yml]`. It refuses `extends` written as a single path with no brackets,
   such as `extends: local.yml`, and a bracket list across lines; for these, add the chex baseline
   to the list by hand. It also refuses a `pre-commit` or `pre-push` hook whose jobs are not a block
   list; for these, write the jobs as a block list, then run `chex init` again.
3. Edit `check:docs` to name the docs checks the repo takes, such as `chex prose length links`. CI
   runs each check that it names as its own step.
4. In `lefthook.yml`, delete `parallel` and the baseline's jobs from `pre-push`, because lefthook
   refuses to run a hook that sets both `parallel` and the baseline's `piped`. In `pre-commit`, the
   baseline file adds no job, `chex init` adds only the `chex-baseline` guard, and neither sets
   `parallel` or `piped`, so that hook keeps whatever `parallel` or `piped` the repo sets. A job the
   repo keeps under `pre-push.jobs` runs before the baseline's, so keep only cheap repo-specific
   gates there. To keep a job of the repo's own in place of a baseline job, such as a typecheck
   under a lower memory cap, list the baseline job's name, such as `chex-typecheck`, under the
   hook's `exclude_tags`.
5. To keep whole-repo `lint` and `typecheck` runs in CI and the push hook, put
   `chex ci-only <check> --` before the real command of each script, such as
   `"typecheck": "chex ci-only typecheck -- tsgo --noEmit"`. Run `bun run typecheck` and expect the
   one-line refusal, and `bun run typecheck --filter <package>` and expect the typecheck to run in
   that package's folder. `chex init` writes the prefix only into a script it adds, so edit your
   existing scripts.
6. Move every whole-tree check the baseline drops, such as type-aware lint, dead code and the full
   suite, into CI as a required check, if CI does not run it already.
7. If the repo lists `pre-push-baseline` in `include` or `skip` in
   `.github/workflows/repo-sync.yml`, keep it in `skip` while `git grep` finds a caller of a
   delivered script, such as `scripts/read-worker-count.ts` in a `test:e2e` script. The
   [retired-files step](../architecture/repo-sync.md#retired-copies) deletes a copy that matches a
   delivered version, and it does not check for callers. Once `git grep` finds none, delete the name
   from `include` or `skip`, and delete `.lefthook/pre-push-baseline.yml` from `extends` in
   `lefthook.yml`, so the push runs one baseline.
