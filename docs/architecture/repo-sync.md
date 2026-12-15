# Repo sync

Repo-sync proposes changes to shared files in a receiving repo. In the manifest, you can see what tools can deliver. In the repo settings, you can see which entries the repo takes. Repo-sync can block a replacement or removal based on the file already in the repo. If you push to the sync branch by hand, the pull request can be held for review.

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

See [Passing main runs](./passing-main-runs.md) for where the delivery commit comes from. See [Shared tooling versions](./shared-tooling-versions.md) for which workflow pins sync moves and which revision supplies the sync scripts.

## Entry selection

Central sync and the dispatch job choose repos from the registry at the fetched tip of tools `main`. Central sync uses the registry settings for repos marked `central`. The dispatch job sends dispatches only to registered repos with `central` off. For those repos, set any `include` and `skip` values in the calling workflow.

Repo-sync reads entries from the manifest at the delivery commit. It starts with default entries that you haven't skipped and opt-in entries in `include`, then follows `needs`. When you put an entry in `skip`, repo-sync stops following that chain at the skipped entry. In the entry's Markdown copies outside `.github/workflows/`, sync strips marked blocks that need a file left out by `except`.

Put only opt-in entries in `include`, keep `include` and `skip` disjoint, and use `needs` to refer to entries in the manifest. Repo-sync rejects violations. Repo-sync checks for duplicate destinations among selected entries after applying `except`, so mutually exclusive entries can share a destination without relying on copy order.

## Existing files

Repo-sync takes the content and mode for a selected destination from tools. To protect jobs you write in the receiving repo, repo-sync accepts an existing workflow if its text contains the delivery marker or a reusable tools workflow path that also appears in the source text. If you edit a marked workflow, repo-sync can still replace it.

Repo-sync blocks the whole entry when it finds a workflow conflict. A caller run can publish the successful entries and then fail, including when its pinned scripts cannot read a selected entry's manifest keys. A caller run requires a commit on tools `main` before running any manifest build in the receiving repo. Central sync plans the whole repo before writing its branch, so a planning failure prevents partial delivery. `bun run check:sync` rejects `build` and `scripts` because central sync prepares file changes without running those builds.

## Retired copies

You can switch between entries that share a destination without removing the file. Repo-sync leaves the destination alone while it appears in the current manifest, even if a retired path reaches it through a linked folder. Repo-sync also keeps a retired file if the run skips any entry that once delivered it, or if any such entry still appears in the manifest and the run doesn't select it.

Use a full source checkout because the cleanup script compares the existing file with source history and refuses shallow checkouts. The script normalizes workflow pins and tries some stripped Markdown variants. Keep that comparison aligned with the copy rules so repo-sync can remove a delivered variant and keep an edited copy. If the run takes the same entry and selects the replacement for a source Git recognizes as renamed, repo-sync can remove the edited old copy too.

Central sync can retire the old caller at its known destination when a job there calls the reusable sync workflow. A mention in a comment or script is insufficient.

## The sync branch

When central sync proceeds past the base pin check, it holds the pull request if any commit beyond the base lacks a verified signature or doesn't identify the sync App as both author and committer. If central sync finds either problem and no pull request is open against the base, the run fails for that repo. Central sync can replace or delete the branch only while its head matches the head central sync read, so a push during the run can hold the pull request too. A caller run can still replace a hand edit when it rebuilds and force-pushes the branch.

An older run defers to a newer pin when it can order the base pins. Central sync checks changed paths before deferring to a newer pin on an App-owned pull request branch. Start every workflow added on that branch with the delivery marker line, including workflows whose paths appear in the manifest. Keep this check separate from replacement, where the run has source content to compare. Once the base has the desired files, central sync can close a pull request whose branch the App still owns.

Sync asks GitHub to enable auto-merge for the head it checked. When the guard runs, it turns off enabled auto-merge if someone other than the pull request's author pushed. A caller leaves auto-merge off if the pull request targets a different base or the run's local diff includes undelivered paths. Pin updates, retired copies, and package script changes limited to declared values count as delivery.
