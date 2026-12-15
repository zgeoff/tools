# Shared tooling versions

The owner gets shared workflow changes through repo-sync and npm package updates through Renovate. Repo-sync can move `zgeoff/tools` workflow pins to the commit it delivers, and the called workflow takes its scripts from the commit GitHub runs. Renovate updates the versions that a repo installs independently of that commit. The workflow can also choose its own npm release of Chex, so the Chex version in the caller's lockfile can differ from the one that runs its shared checks.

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

A workflow pin is the full commit ID in a job's `uses` reference. A step script is source that a reusable workflow downloads to the runner and executes there.

See [Passing main runs](./passing-main-runs.md) for how repo-sync picks a commit to deliver and [Repo-sync](./repo-sync.md) for which files it can replace or retire and when a human edit holds its pull request.

## Workflow pins

Tools keeps `@main` in the caller templates. When repo-sync delivers a file change, it pins tools calls in copied workflows and regular workflow files to the delivery commit. This lets the owner adopt a workflow and the files it expects in one pull request. Keep the commit ID as the ref and `# main` as a comment where YAML permits it. The Renovate preset disables updates to `zgeoff/tools` through its GitHub Actions manager, which would otherwise use the comment to track `main`.

When repo-sync has no other file changes to deliver, it compares the existing pinned commits with the delivery commit. The comparison covers reusable workflows, the downloader, the tools Bun version, and the step scripts registered by the sync code and their relative imports. Repo-sync looks for reusable workflows in both commits, so a workflow that loses its `workflow_call` trigger still counts as a change. The dispatch planner uses the same definition of pinned sources, so a script change can both trigger a dispatch and justify a pull request that moves pins alone. The set is shared across workflows, so that change can move a repo's pins even if it calls a different workflow. If you add a download outside the registered script sets, include it in the comparison. A change to a script fetched directly can otherwise leave downstream pins where they are.

Repo-sync checks Git ancestry before replacing pins. It leaves a repo's `main` alone when it already pins a descendant of the delivery commit. In central sync, a pull request with a newer pin waits if the sync app wrote all its commits and the diff passes the path check. Central sync fails the repo if a pin it reads has unknown order or if an app-written branch with a newer pin fails the path check. Keep the `main` rechecks around branch and pull request writes, because a concurrent merge can invalidate the pin comparison. The sync job that runs in the downstream repo also refuses a delivery commit outside tools' `main` before it runs builds from that commit.

## Reusable workflow scripts

Build `TOOLS_URL` from `job.workflow_repository` and `job.workflow_sha` so the workflow, its downloader, and its scripts come from the same commit. Use the caller's checkout for the code under test. Jobs that need the tools Bun version get it from the same URL. Jobs that check the caller's Bun project can use the caller's version. The sync workflow that runs in a downstream repo can load its scripts at its own pin and deliver a different commit selected for that run.

The downloader keeps the scripts and their relative imports at the same paths under `$RUNNER_TEMP/tools` that they have in tools. Keep the downloader free of local imports because the workflow fetches it before the rest of the source. When scanning `.ts` and `.js` files, the downloader accepts built-in modules, follows relative imports and refuses package imports. It rejects an unknown script set, a URL without a full commit ID, or a missing `RUNNER_TEMP` before fetching the set. It retries transient fetch failures at the same URL and fails immediately if a script is missing there.

## npm package versions

Opt a repo into the shared Renovate preset with `extends: github>zgeoff/tools`. The publish workflow can wake Renovate with `first-party-published` between scheduled runs. For catalog bumps, the preset runs Bun to refresh the lockfile on the update branch. For packages with an `init` task, the branch can carry the wiring the installed release writes too. Keep those tasks within `RENOVATE_ALLOWED_COMMANDS` so the self-hosted job can run them. When Bun enforces release age, list first-party packages in `minimumReleaseAgeExcludes` to install their releases early.

For a shared check that runs `bun x "$CHEX"`, Renovate updates the exact npm version in the tools workflow through a custom manager. `check:chex-pin` checks that the manager can find the workflow's pin. Callers get the new version when repo-sync moves their pins to a commit containing it. Bumping the caller's installed Chex changes the commands that use that install. For checks that use `CHEX`, change the workflow's `CHEX` pin to select a release.
