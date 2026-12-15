# Passing main runs

GitHub Actions records which commits passed the `Main` workflow on a push to `main`. The slow-test picker looks to its repository's latest listed passing push for a comparison base. Sync can choose a delivery commit from passing pushes in `zgeoff/tools`. Both can pick up changes from pushes that had no passing run of their own.

```mermaid
flowchart LR
    Main[Main push run] -->|success| Runs[GitHub Actions run history]
    Runs -->|comparison base| Tests[Slow-test picker]
    Runs -->|delivery range| Dispatch[Sync dispatch]
    Runs -->|delivery commit| Central[Central sync]
    Dispatch -->|commit ID| Caller[Downstream sync]
    Runs -->|catch-up commit| Caller
```

A comparison base is the earlier commit in the picker's diff. A workflow pin fixes a call to a particular tools commit. [Shared tooling versions](./shared-tooling-versions.md) explains what that pin controls. [Repo sync](./repo-sync.md) explains how a chosen commit becomes a downstream pull request.

## The Main push run

Push runs share a concurrency group that lets a running push finish while a waiting push can be replaced. Scheduled and manual runs have their own groups so they leave the push queue alone. When looking up passing pushes, both consumers use the whole run's conclusion, including any release and publish jobs that ran.

## The slow-test comparison base

The picker takes the newest listed passing push as its base if the run's `repository.full_name` matches the repository under test and its commit is an ancestor of the pushed commit. When the lookup or ancestry check yields no usable base, the picker selects all slow tests except those marked `daily`. Keep the diff anchored at the passing commit so changes that survive a failed or skipped run can still select tests.

When path selection applies, `run-when-changed` uses the diff and `always` selects the test regardless of paths. On a push, the picker selects all slow tests except `daily` for changes that match its lockfile, toolchain or workflow rules. Moving only recognized unquoted `zgeoff/tools` commit pins leaves path selection in effect for that workflow edit. The schedule runs daily tests too, and the owner can name them in a manual run. The picker fails on an unknown test named in a manual run, missing required inputs or an invalid plan because it cannot make a trustworthy selection.

## The sync commit

Sync dispatch admits a successful `Main` push on `main` from `zgeoff/tools`. It compares the commit listed after the first match for the triggering SHA with the newest listed passing commit, so a late dispatch can still send the newest passing commit. If the triggering commit is absent from the listing, it uses that commit as the delivery target and the newest listed one as the base. With no base in a successful lookup, it plans delivery without a diff. A failed lookup or diff stops dispatch. Compare the manifest, its tools sources, and reusable workflows and their support files at both endpoints so removals and changes behind pins can trigger delivery.

Sync uses the registry on tools' `main` to route eligible repositories to central sync or to `zgeoff-tools-sync` dispatches. A downstream run takes its delivery target from the dispatched commit when given one. A run without one can recover a missed dispatch by looking up the newest passing commit, with its workflow pin as a fallback if the lookup yields no usable ID. The receiver checks that the commit is on tools' `main` before running manifest builds. It skips a commit superseded by a newer pin on the downstream base branch or open sync pull request, and stops when it cannot read or order the pins it needs.

Central sync can wake after a failed `Main` push, on a schedule or at the owner's request. It looks back to the newest passing commit that contains the central sync script and runs that revision's script. If it exhausts the listing without finding one, it warns and skips delivery. If GitHub cannot list runs or the search stops making progress, the picker fails. A later central run can replace a waiting one. Central sync also checks for newer pins because the chosen commit can lag behind a downstream repository.
