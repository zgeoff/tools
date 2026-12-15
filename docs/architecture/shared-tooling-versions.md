# Shared tooling versions

Get shared workflow changes through repo-sync and npm package updates through Renovate. Repo-sync
can move `zgeoff/tools` workflow pins to the commit it delivers, and the called workflow fetches its
scripts from the commit GitHub runs. Renovate updates a repo's installed package versions
independently of the workflow commit. A workflow can specify its own npm release of Chex, so the
Chex version in the caller's lockfile can differ from the one that runs its shared checks.

```mermaid
flowchart LR
    Tools[Tools commit] --> Sync[Repo-sync pull request]
    Sync --> Pin[Workflow pin]
    Pin --> Run[Reusable workflow]
    Run --> Scripts[Step scripts from the workflow commit]
    Run --> Chex[Chex release named by the workflow]
    Npm[npm releases] --> Renovate[Renovate pull request]
    Renovate --> Lock[Repo dependency versions and lockfile]
```

A workflow pin is the full commit ID in a job's `uses` reference. A step script is source that a
reusable workflow downloads to the runner and executes there.

See [Passing main runs](./passing-main-runs.md) for how repo-sync picks a commit to deliver. See
[Repo-sync](./repo-sync.md) for which files repo-sync can replace or retire and when it leaves a
pull request on hold after a human edit.

## Workflow pins

Keep `@main` in the tools caller templates. When repo-sync delivers a file change, it pins tools
calls in copied workflows and regular workflow files to the delivery commit so you can adopt a
workflow and the files it expects in one pull request. Keep the commit ID as the ref and `# main` as
a comment where YAML permits it. Under the Renovate preset, the GitHub Actions manager skips updates
to `zgeoff/tools` because it would otherwise use the comment to track `main`.

When repo-sync has no other file changes to deliver, it compares the existing pinned commits with
the delivery commit. Repo-sync checks reusable workflows, the downloader, the tools Bun version, and
the step scripts it registers, including their relative imports. The slow-test picker runs commands
from the pinned root `package.json`, which repo-sync omits from the comparison. Repo-sync looks for
reusable workflows in both commits, so a workflow that loses its `workflow_call` trigger still
counts as a change.

The dispatch planner compares the same sources. A script change can trigger a dispatch and a pull
request that updates only pins. The planner checks every reusable workflow, so a script change can
move pins even in repos that call a different workflow. If you add a download for a script outside
the registered sets, include that download in the comparison so changes to the script can move
downstream pins.

## Reusable workflow scripts

Build `TOOLS_URL` from `job.workflow_repository` and `job.workflow_sha` so the workflow, its
downloader, and its scripts come from the same commit. Use the caller's checkout for the code under
test. If a job needs the tools Bun version, get it from the same URL. If a job checks the caller's
Bun project, you can use the caller's version. The sync workflow that runs in a downstream repo can
load its scripts at its own pin and deliver a different commit selected for that run.

The downloader keeps the scripts and their relative imports at the same paths under
`$RUNNER_TEMP/tools` that they have in tools. Keep the downloader free of local imports because the
workflow fetches it first. Use built-in modules or relative imports in downloaded scripts so they
run without installed packages.

## npm package versions

The publish workflow can trigger Renovate with `first-party-published` between scheduled runs. With
the shared preset, Renovate refreshes the lockfile for catalog updates. For agent-hooks, Chex and
rig, Renovate runs `init` and manages the merge itself so it can hold the update if setup fails.
Keep those tasks within `RENOVATE_ALLOWED_COMMANDS` so the self-hosted job can run them.

For a shared check that runs `bun x "$CHEX"`, Renovate updates the exact npm version in the tools
workflow through a custom manager. `check:chex-pin` checks that the manager can find the workflow's
pin. Callers get the new version when repo-sync moves their pins to a commit containing it. Bumping
the caller's installed Chex changes the commands that use that install. For checks that use `CHEX`,
change the workflow's `CHEX` pin to select a release.
