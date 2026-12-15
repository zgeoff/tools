# Repo sync

Repo-sync proposes the shared files that a receiving repo should carry. The manifest says what tools can deliver, and the repo settings say which entries it takes. The file already in the repo can block a replacement or a removal. A push by hand to the sync branch can hold the pull request for review.

```mermaid
flowchart LR
    Manifest[Manifest] --> Selection[Entry selection]
    Settings[Repo settings] --> Selection
    Selection --> Plan[Copy and removal plan]
    Base[Base branch] --> Plan
    History[Earlier manifests and sources] --> Plan
    Plan --> PR[Sync pull request]
    Push[Push by hand] --> Guard[Repo-sync guard]
    Guard -->|Can turn off auto-merge| PR
```

A manifest entry groups source files and their destinations and can depend on other entries. The base branch is the receiving repo branch the run builds from. The sync branch carries the proposed changes.

[Passing main runs](./passing-main-runs.md) explains where the delivery commit comes from. [Shared tooling versions](./shared-tooling-versions.md) explains which workflow pins sync moves and which revision supplies the sync scripts.

## Entry selection

The central writer and the dispatch job choose repos from the registry at the fetched tip of tools `main`. The central run uses registry settings for the repos it syncs, all marked `central`. The dispatch job limits dispatches to registered repos with `central` off. Those repos supply `include` and `skip` through the calling workflow.

The manifest at the delivery commit supplies the entries. Selection starts with unskipped default entries and opt-in entries named in `include`, then follows `needs`. A `skip` cuts off that chain at the skipped entry. In the entry's Markdown copies outside `.github/workflows/`, sync strips marked blocks that need a file left out by `except`.

Repo-sync refuses an `include` that names something other than an opt-in entry, a name in both `include` and `skip`, or a `needs` reference the manifest cannot resolve. It checks for two selected entries naming the same target path after applying `except`, so mutually exclusive entries can share a destination without relying on copy order.

## Existing files

Tools supplies the content and mode for a selected destination. To protect jobs the repo wrote itself, repo-sync accepts existing workflow text with the delivery marker or a reusable tools workflow path found in the source text. Editing a marked workflow leaves it eligible for replacement.

A workflow conflict blocks the whole entry. A caller run can publish the successful entries and then fail, including when its pinned scripts cannot read a selected entry's manifest keys. That route requires a commit on tools `main` before running any manifest build in the receiving repo. Central sync plans the whole repo before writing its branch, so a planning failure prevents partial delivery. `bun run check:sync` rejects `build` and `scripts` because central sync prepares file changes without running those builds.

## Retired copies

Retired-file cleanup leaves a destination alone while the current manifest lists it, even if a retired path reaches it through a linked folder. That lets the owner switch entries that share a destination without a removal. Cleanup also keeps a retired file if any entry that once delivered it is skipped or remains in the manifest and the run did not take it.

The cleanup script refuses shallow source checkouts because it needs their history. It compares the existing file with source history, normalizing workflow pins and trying some stripped Markdown variants. Keep that comparison aligned with the copy rules so a delivered variant can retire and an edited copy can stay. If the run takes the same entry and selects the replacement for a source Git recognizes as renamed, cleanup can remove the edited old copy too.

Central sync recognizes the old caller at its known destination by a job that calls the reusable sync workflow. This lets the central writer retire the caller without treating a mention in a comment or script as a call.

## The sync branch

If the base pin check lets the run proceed, central sync holds the pull request if any commit beyond the base lacks a verified signature or fails to identify the sync App as both author and committer. If that ownership check fails and no pull request is open against the base, central sync fails the repo. Central sync needs the head it read to replace or delete the branch, so a push during the run can hold the pull request too. A caller run can still replace a hand edit when it rebuilds and force-pushes the branch.

An older run defers to a newer pin when it can order the base pins. Central sync checks changed paths before deferring to a newer pin on an App-owned pull request branch. A workflow added by that branch must start with the delivery marker line even if the manifest names its path. Keep this check separate from replacement, where the run has source content to compare. Once the base has the desired files, central sync can close a pull request whose branch the App still owns.

Sync asks GitHub to enable auto-merge for the head it checked. When the guard runs, it turns off enabled auto-merge if someone other than the pull request's author pushed. A caller leaves auto-merge off if the pull request targets a different base or the run's local diff includes undelivered paths. Pin updates, retired copies, and package script changes limited to declared values count as delivery.
