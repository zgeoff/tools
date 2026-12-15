# Passing main runs

GitHub Actions records which commits passed the `Main` workflow on a push to `main`. The slow-test
picker looks up its repository's latest listed passing push to find a comparison base. Sync can
choose a delivery commit from passing pushes in `zgeoff/tools`. The picker and sync can each include
changes from pushes that had no passing run of their own.

```mermaid
flowchart LR
    Main[Main push run] -->|success| Runs[GitHub Actions run history]
    Runs -->|comparison base| Tests[Slow-test picker]
    Runs -->|delivery range| Dispatch[Sync dispatch]
    Runs -->|delivery commit| Central[Central sync]
    Dispatch -->|commit ID| Ref[Caller ref input]
    Ref --> Caller[Downstream sync]
    Runs -->|catch-up commit| Caller
```

A comparison base is the earlier commit in the picker's diff. A workflow pin fixes a call to a
particular tools commit. See [Shared tooling versions](./shared-tooling-versions.md) for what the
pin controls and [Repo sync](./repo-sync.md) for how sync delivers a chosen commit through a
downstream pull request.

## The Main push run

Keep push runs in one concurrency group. GitHub Actions lets the active run finish and can replace a
waiting run. Keep scheduled and manual runs in their own groups so they stay out of the push queue.
Use the whole run's conclusion when looking up passing pushes for the picker or sync, including any
release and publish jobs that ran.

## The slow-test comparison base

The picker considers only the newest listed passing push. It uses that commit as the base if the run
belongs to the repo under test and the commit is an ancestor of the pushed commit. The diff then
includes changes carried forward from pushes whose runs failed or were skipped. Without a usable
base, the picker selects all slow tests except `daily`.

When path selection applies, the picker uses the diff for tests marked `run-when-changed` and
selects tests marked `always` regardless of paths. On a push, the picker selects all slow tests
except `daily` for changes that match its lockfile, toolchain or workflow rules. If you edit only
recognized, unquoted `zgeoff/tools` commit pins in a workflow, the picker still selects by path
unless another rule selects all tests. In tools, changes under `scripts/` or `sync/` select every
non-daily slow test. Scheduled runs include daily tests. The owner can also name them in a manual run.

## The sync commit

Sync dispatch accepts only passing pushes in tools. It compares passing commits. If the dispatch
runs late, it can use a newer passing commit. It checks the manifest, the listed sources and the
[sources behind workflow pins](./shared-tooling-versions.md#workflow-pins) at both commits so
removals can trigger delivery.

The shipped caller passes the dispatch commit in `ref`. The downstream workflow uses a nonempty
`ref`. Otherwise, the workflow looks up the newest passing commit to catch missed
dispatches and falls back to its own pin if it finds no usable ID. The receiver checks that the
delivery commit is on tools' `main` before running manifest builds. If the downstream base or open
sync pull request has a newer pin, the receiver skips the commit. If the receiver cannot read or
order the pins it needs, it stops.

Central sync can run after a failed `Main` push, on a schedule or at the owner's request. It picks
the newest passing commit that contains the central sync script and runs that copy. If central sync
checks the full listing and finds no passing commit with the script, it warns and skips delivery. If
GitHub cannot list runs or the search stalls, the central sync commit lookup fails. GitHub Actions
can replace a waiting central sync run with a later one. The chosen commit can be older than a
downstream repo's pin. See how [central sync handles newer pins](./repo-sync.md#the-sync-branch).
