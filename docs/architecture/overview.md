# Shared tooling

The owner makes shared tooling changes in `zgeoff/tools` and can deliver them through Git or npm.
GitHub Actions checks the pull request, then checks the merged commit on `main`. Repo-sync proposes
shared files and workflow pins in the receiving repo. The publish job sends eligible versions to npm.
You can update the packages in your repo on your own schedule.

```mermaid
flowchart TD
    Local[Local checks] --> PR[Pull request checks]
    PR -->|Merge to main| Main[Main push run]
    Main -->|Push run results| Sync[Repo-sync]
    Main -->|Prerequisites succeed or are skipped| Release[Release job]
    Main -->|Packed tarballs| Publish[npm publish]
    Release -->|Release pull request merges| Main
    Release -->|Successful release job| Publish
    Recovery[Recovery dispatch on main] -->|Packed tarballs, tag check skipped| Publish
    Sync -->|May open or update| SyncPR[Sync pull request]
    Publish -->|May prompt| UpdatePR[Dependency pull request]
    SyncPR --> Receiving[Configured receiving repo checks]
    UpdatePR --> Receiving
```

## Local checks

When you commit in tools, Lefthook fixes and restages matching staged files. The pre-push checks use
the installed packages and limit expensive checks to the branch where possible. They use
`rig related` to select unit tests for the branch. `chex uncommitted` blocks the push if you have
uncommitted edits to paths the checked-out branch changes, because later checks read those paths
from disk. When you push another branch, run history checks such as `chex commits --pushed-refs`
against the refs Git sends so you check the right commits.

The [hook startup stub](../../sync/src/hooks/start.ts) passes the harness payload to the installed
agent-hooks package. Pass the same stdin to the retry after installation so the package can read the
original tool call.

## Pull request and main checks

The shared checks run [configured repo scripts](../guides/ci-settings.md) alongside checks supplied
by tools. The [slow-test picker](./passing-main-runs.md#the-slow-test-comparison-base) uses passing
push runs to cover changes that reached `main` between successful runs. Keep the shared checks on
pull requests and pushes to `main` when you change what qualifies a commit for release.

Keep the job that can write to the pull request separate from jobs that run the pull request's code.
The pinned gate reports the required check, `pr / checks`. The gate needs at least one job
result and accepts success and skip results. Include new jobs in the gate's dependencies so their
failures reach that check. The gate validates reports before using them for comments or the docs
checkbox. If a newer push has moved the pull request head, the older run skips comments and updates
to the docs checkbox. The newer run handles both.

When a repo has a rig config, the [lint plugin](../../packages/oxlint-config/plugin.js) loads that
repo’s copy of rig so lint and the test runner resolve the same lane time limits.

## Delivery

You can review changes before they land because both
[repo-sync routes](./repo-sync.md#entry-selection) can open a pull request. You can update a
receiving repo's [workflow pin](./shared-tooling-versions.md#workflow-pins) and installed package
versions independently.

Before allowing tags, the release job checks that the newest pending release pull request merged at
the tested commit or an ancestor. A later run can tag an ancestor. In a normal run, the publish job
checks that the version is absent from npm and that the release tag points to the commit used to
pack the tarballs. The job checks each tarball's digest before publishing. The calling workflow uses
npm trusted publishing, so it needs no npm token. Keep package builds and install scripts out of the
publish job. To publish selected packages without the tag check, use a
[recovery dispatch](../../RELEASING.md#troubleshooting).

The [release asset workflow](../../.github/workflows/release-assets.yml) verifies the checksum list
against the build output and checks each file against the list. It uploads and attests files only
for the release tagged at the build commit, so the files match the release source.

The [audit repair workflow](../../.github/workflows/audit-fix.yml) opens a pull request for
dependency fixes. When the workflow adds or renews an ignore, it turns off auto-merge so you can
review the decision to defer the fix.

## What GitHub, npm, and the receiving repos hold

```mermaid
flowchart LR
    Tools[Tools source and release tags on GitHub] --> Actions[Runs and artifacts in GitHub Actions]
    Tools -->|Reusable workflows| Repos[Receiving repos on GitHub]
    Actions -->|Sync pull requests| Repos
    Actions -->|Trusted publishing| Npm[Versioned tarballs on npm]
    Npm -->|Package install| Checkout[Installed packages in the local checkout]
    Repos -->|Dependency declarations and lockfile| Checkout
```

The owner keeps the shared sources and the rules for delivering them in tools. To see which copies
and pins a receiving repo uses, check its commits and lockfile. The receiving repo owns the copies
and pins it accepts. Repo-sync can deliver a revision from a
[passing main run](./passing-main-runs.md#the-sync-commit). Check npm to see whether you can install
a tagged package version.
