# Shared tooling

The owner can change shared tooling in `zgeoff/tools` and deliver it through Git or npm. GitHub Actions checks the pull request, then checks the merged commit on `main`. Repo-sync proposes shared files and workflow pins in the receiving repo. The publish job uploads each public package to npm under its own version, so a repo can take a package update on its own schedule.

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

A repo calls a reusable workflow from its own GitHub Actions run. Use a workflow pin to choose the commit that contains the reusable workflow. Repo-sync proposes changes to the files and pins a repo keeps in Git.

See [Passing main runs](./passing-main-runs.md) for which run slow-test selection and repo-sync can use. See [Repo-sync](./repo-sync.md) for which files repo-sync can replace or retire and when it holds a pull request. See [Shared tooling versions](./shared-tooling-versions.md) for how workflow pins, workflow scripts, and installed package versions change.

## Local checks

When you commit in tools, Lefthook fixes and restages matching staged files. The pre-push checks use the installed packages and limit expensive checks to the branch where possible. For example, `rig related` selects unit tests for the branch. `chex uncommitted` blocks the push if you have uncommitted edits to paths the checked-out branch changes, because later checks read those paths from disk. Run history checks such as `chex commits --pushed-refs` against the refs Git sends so you check the right commits when you push another branch.

## Pull request and main checks

The shared checks run selected repo scripts alongside checks supplied by tools. To select repo scripts, list them under `scripts`. `chex ci-plan --json` looks up the listed scripts in an existing `package.json` and rejects recognized shared checks and built-in test lanes that belong in `slow-tests`. On pushes to `main`, `Main` checks the commit and runs selected slow jobs so the release job can use the commit that passed. Keep the shared checks on pull requests and pushes to `main` when you change what qualifies a commit for release.

Keep the job that can write to the pull request separate from jobs that run the pull request's code. The pinned gate reports `pr / checks`, the required check. It requires a nonempty list of job results and accepts success and skip results. Include new jobs in the gate's dependencies so their failures reach that check. The gate validates reports before using them for comments or the docs checkbox. If a newer push has moved the pull request head, the gate leaves those updates to the newer run.

## Delivery

Central repo-sync writes through the GitHub API. With dispatch, the receiving repo's own workflow writes the changes. The central job and dispatcher each select repos from the registry at `origin/main` in their own checkout. Both routes can propose a pull request so the receiving repo can check the change before it lands.

Before allowing tags, the release job checks that the newest pending release pull request merged at the tested commit or an ancestor. For a normal publish, the version tag must point to the commit that supplied the tarball. The publish job checks each tarball's digest before publishing it. The calling workflow gets access through npm trusted publishing and needs no npm token. Keep package builds and install scripts out of that job. To publish selected packages without the tag check, use a recovery dispatch on `main`. Rerun the job to finish a partial publish. The job skips versions it finds on npm.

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

The owner keeps the shared sources and the rules for delivering them in tools. Check the receiving repo's commits and lockfile to see what it uses, because the repo owns the copies and pins it has accepted. A successful `Main` push run can make a revision available to repo-sync. Check npm to see whether you can install a tagged package version.
