# Shared tooling

The owner can change shared tooling in `zgeoff/tools` and deliver it through Git or npm. GitHub Actions checks the pull request and checks the merged commit again on `main`. Repo-sync proposes shared files and workflow pins in the receiving repo. The publish job sends public packages to npm under their own versions, so a repo can take a package update on its own schedule.

```mermaid
flowchart TD
    Local[Local checks] --> PR[Pull request checks]
    PR -->|Merge to main| Main[Main push run]
    Main -->|Push run results| Sync[Repo-sync]
    Main -->|Prerequisites succeed or are skipped| Release[Release job]
    Main -->|Packed tarballs| Publish[npm publish]
    Release -->|Release pull request merges| Main
    Release -->|Tag matches the packed commit| Publish
    Sync -->|May open or update| SyncPR[Sync pull request]
    Publish -->|May prompt| UpdatePR[Dependency pull request]
    SyncPR --> Receiving[Configured receiving repo checks]
    UpdatePR --> Receiving
```

A workflow pin names the commit that supplies a reusable workflow, which is a workflow another repo calls from its own GitHub Actions run. Repo-sync is the automation that proposes changes to the files and pins a repo keeps in Git.

See [Passing main runs](./passing-main-runs.md) for the run that slow-test selection and sync can use. See [Repo-sync](./repo-sync.md) for which files sync can replace or retire and when it holds a pull request. See [Shared tooling versions](./shared-tooling-versions.md) for how workflow pins, workflow scripts, and installed package versions move.

## Local checks

In tools, Lefthook fixes and restages matching staged files when you commit. The pre-push checks use the installed packages and narrow expensive checks to the branch where they can, as `rig related` does for unit tests. `chex uncommitted` blocks the push when the checkout has uncommitted changes to paths changed by the checked-out branch, because later checks read those paths from disk. Keep history checks such as `chex commits --pushed-refs` tied to the refs Git sends, so a push of another branch checks the right commits.

## Pull request and main checks

The shared checks run selected repo scripts alongside checks supplied by tools. Under `scripts`, `chex ci-plan --json` checks names against an existing `package.json` and rejects recognized shared checks and built-in test lanes that belong in `slow-tests`. On pushes to `main`, `Main` checks the commit and runs selected slow jobs so the release job can use the commit that passed. Keep the shared checks on both paths when you change what qualifies a commit for release.

Keep the job that can write to the pull request separate from jobs that run its code. The pinned gate reports `pr / checks`, the required check. It requires a nonempty list of job results and accepts success and skip results. Include new jobs in the gate's dependencies so their failures reach that check. The gate validates reports before using them for comments or the docs checkbox. When it sees that a newer push has moved the pull request head, it leaves those updates to the newer run.

## Delivery

Central repo-sync writes through the GitHub API. The dispatch path asks a receiving repo's own workflow to do the write. The central job and dispatcher each use their own checkout's `origin/main` registry to select repos. Both routes can propose a pull request so the receiving repo can check the change before it lands.

Before allowing tags, the release job checks that the newest pending release pull request merged at the tested commit or an ancestor. For a normal publish, a tag naming the version must point to the commit that supplied the tarball. The publish job checks each tarball's digest before publishing it and uses npm trusted publishing, which grants access to the calling workflow without an npm token. Keep package builds and install scripts out of that job. A recovery dispatch on `main` can publish selected packages without the tag check. A rerun skips versions it finds on npm, so it can finish a partial publish.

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

The owner keeps the shared sources and the rules for delivering them in tools. The receiving repo owns the copies and pins it has accepted, so its commits and lockfile tell you what it uses. A successful `Main` push run can make a revision available to sync. Check npm for whether a tagged package version is available to install.
