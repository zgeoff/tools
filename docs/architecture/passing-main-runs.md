# Passing main runs

GitHub Actions records which commits passed the `Main` workflow on a push to `main`. The slow-test picker looks up its repository's latest listed passing push to find a comparison base. Sync can choose a delivery commit from passing pushes in `zgeoff/tools`. Both can include changes from pushes that had no passing run of their own.

```mermaid
flowchart LR
    Main[Main push run] -->|success| Runs[GitHub Actions run history]
    Runs -->|comparison base| Tests[Slow-test picker]
    Runs -->|delivery range| Dispatch[Sync dispatch]
    Runs -->|delivery commit| Central[Central sync]
    Dispatch -->|commit ID| Caller[Downstream sync]
    Runs -->|catch-up commit| Caller
```

A comparison base is the earlier commit in the picker's diff. A workflow pin fixes a call to a particular tools commit. See [Shared tooling versions](./shared-tooling-versions.md) for what the pin controls and [Repo sync](./repo-sync.md) for how sync delivers a chosen commit through a downstream pull request.

## The Main push run

Push runs share a concurrency group. GitHub Actions lets the active run finish and can replace a waiting run. Keep scheduled and manual runs in their own groups so they stay out of the push queue. Use the whole run's conclusion when looking up passing pushes for the picker or sync, including any release and publish jobs that ran.

## The slow-test comparison base

The picker considers only the newest listed passing push. It uses that run's commit as the base if the run belongs to the repository under test and the commit is an ancestor of the pushed commit. Keep that base so the picker can select tests for changes that survive failed or skipped runs. Without a usable base, the picker selects all slow tests except `daily`.

When path selection applies, the picker uses the diff for tests marked `run-when-changed` and selects tests marked `always` regardless of paths. On a push, the picker selects all slow tests except `daily` for changes that match its lockfile, toolchain or workflow rules. Keep path selection for workflow edits that change only recognized, unquoted `zgeoff/tools` commit pins. Scheduled runs include daily tests. The owner can also name them in a manual run. The picker fails when you name an unknown test in a manual run, required inputs are missing or the plan is invalid. In those cases, it cannot reliably select tests.

## The sync commit

Sync dispatch accepts only successful `Main` push runs on `main` in `zgeoff/tools`. Use the commit listed after the first match for the triggering SHA as the base and the newest listed passing commit as the target. A late dispatch can still send the newest passing commit. If the triggering commit is absent from the listing, use it as the delivery target and use the newest listed passing commit as the base. If the lookup succeeds and yields no base, plan delivery without a diff. Stop dispatch if either the lookup or the diff fails. At both endpoints, compare the manifest, the `zgeoff/tools` sources it lists, and reusable workflows and their support files so removals and changes behind pins can trigger delivery.

Sync uses the registry on tools' `main` to route eligible repositories to central sync or to `zgeoff-tools-sync` dispatches. Use the dispatched commit as the downstream delivery target when the dispatch includes one. Without a dispatched commit, look up the newest passing commit to recover a missed dispatch. If the lookup yields no usable ID, use the downstream run's workflow pin. The receiver checks that the commit is on tools' `main` before running manifest builds. It skips a commit superseded by a newer pin on the downstream base branch or open sync pull request, and stops when it cannot read or order the pins it needs.

Central sync can run after a failed `Main` push, on a schedule or at the owner's request. It looks back to the newest passing commit that contains the central sync script and runs that revision's script. If central sync finds no passing commit with the script after checking the full listing, it warns and skips delivery. If GitHub cannot list runs or the search stops making progress, the picker fails. GitHub Actions can replace a waiting central sync run with a later one. Central sync also checks for newer pins because the chosen commit can lag behind a downstream repository.
