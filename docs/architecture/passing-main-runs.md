# Passing main runs

GitHub Actions records which commits passed the `Main` workflow on a push to `main`. The slow-test
picker looks up its repository's latest listed passing push to find a comparison base. Sync can
choose a delivery commit from passing pushes in `zgeoff/tools`. Both can include changes from pushes
that had no passing run of their own.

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

Push runs share a concurrency group. GitHub Actions lets the active run finish and can replace a
waiting run. Keep scheduled and manual runs in their own groups so they stay out of the push queue.
Use the whole run's conclusion when looking up passing pushes for the picker or sync, including any
release and publish jobs that ran.

## The slow-test comparison base

The picker considers only the newest listed passing push. It uses that commit as the base if the run
belongs to the repo under test and the commit is an ancestor of the pushed commit. The diff then
includes changes that survived failed or skipped runs. Without a usable base, the picker selects all
slow tests except `daily`.

When path selection applies, the picker uses the diff for tests marked `run-when-changed` and
selects tests marked `always` regardless of paths. Under `image-pins` in `.github/ci.yml`, a repo
can list the pins of images and packages that a `Main` run already tested, in any file, a lockfile
included. When the diff holds nothing but new values of those pins, the picker selects only the
`always` tests. With any other change in the diff, such as an earlier commit that no run passed on,
the picker uses path selection and also selects the tests marked `always-except-image-pins`. On a
push, the picker selects all slow tests except `daily` for changes that match its lockfile,
toolchain or workflow rules. Workflow edits that change only recognized, unquoted `zgeoff/tools`
commit pins leave path selection in place unless another rule selects all tests. In tools, changes
under `scripts/` or `sync/` select every non-daily slow test. Scheduled runs include daily tests.
The owner can also name them in a manual run.

## The sync commit

Sync dispatch accepts only passing pushes in tools. It compares passing commits and can use a newer
passing commit when the dispatch runs late. It checks the manifest, the listed sources and the
[sources behind workflow pins](./shared-tooling-versions.md#workflow-pins) at both commits so
removals can trigger delivery.

The downstream workflow uses a nonempty `ref` first. The shipped caller passes the dispatch commit
there. With no input, the workflow looks up the newest passing commit to catch missed dispatches and
falls back to its own pin if the lookup yields no usable ID. The receiver checks that the delivery
commit is on tools' `main` before running manifest builds. It skips a commit superseded by a newer
pin on the downstream base or open sync pull request, and stops if it cannot read or order the pins
it needs.

Central sync can run after a failed `Main` push, on a schedule or at the owner's request. It picks
the newest passing commit that contains the central sync script and runs that copy. If central sync
checks the full listing and finds no passing commit with the script, it warns and skips delivery. If
GitHub cannot list runs or the search stalls, the picker fails. GitHub Actions can replace a waiting
central sync run with a later one. The chosen commit can lag behind a downstream repo. See how
[central sync handles newer pins](./repo-sync.md#the-sync-branch).
