# Repo sync

Repo-sync proposes changes to shared files in a receiving repo. Check the manifest for what tools can deliver and the repo settings for which entries the repo takes. Repo-sync can block a replacement or removal based on the existing file. If you push to the sync branch by hand, the pull request can be held for review.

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

A manifest entry groups source files and their destinations and can depend on other entries. The base branch is the branch the run builds from. Central sync uses the receiving repo's default branch. The sync branch carries the proposed changes.

See [Passing main runs](./passing-main-runs.md) for where the delivery commit comes from. See [Shared tooling versions](./shared-tooling-versions.md) for which workflow pins sync moves and which revision supplies the sync scripts.

## Entry selection

Central sync writes through the GitHub API. The dispatched workflow writes from the receiving repo. Both jobs choose repos from the registry at the fetched tip of tools `main`. For repos marked `central`, set `include` and `skip` in the registry. The dispatcher sends events only to registered repos with `central` off. Set any `include` and `skip` values for those repos in the calling workflow.

Repo-sync reads entries from the manifest at the delivery commit. It starts with default entries that you haven't skipped and opt-in entries in `include`, then follows `needs`. When you put an entry in `skip`, repo-sync stops following that chain at the skipped entry. In the entry's Markdown copies outside `.github/workflows/`, sync strips marked blocks that need a file left out by `except`.

Put only opt-in entries in `include`, keep `include` and `skip` disjoint, and use `needs` to refer to entries in the manifest. Repo-sync rejects violations. Repo-sync checks for duplicate destinations among selected entries after applying `except`, so mutually exclusive entries can share a destination without relying on copy order.

## Existing files

Repo-sync copies source content with the destination mode from the manifest. To protect jobs you write in the receiving repo, sync checks for the delivery marker or a reusable tools workflow path shared with the source. Central sync skips that check if the resolved destination is missing or is a symlink. If you edit a marked workflow, repo-sync can still replace it.

Repo-sync blocks the whole entry when it finds a workflow conflict. A caller run can publish the successful entries and then fail, including when its pinned scripts cannot read a selected entry's manifest keys. Central sync plans the whole repo before writing its branch, so a planning failure prevents partial delivery. `bun run check:sync` rejects `build` and `scripts` because central sync prepares file changes without running those builds.

## Retired copies

You can switch between entries that share a destination without removing the file. Repo-sync leaves the destination alone while it appears in the current manifest, even if a retired path reaches it through a linked folder. Repo-sync also keeps a retired file if the run skips any entry that once delivered it, or if any such entry still appears in the manifest and the run doesn't select it.

Use a full source checkout because the cleanup script compares the existing file with source history and refuses shallow checkouts. The script normalizes workflow pins and tries some stripped Markdown variants. Keep that comparison aligned with the copy rules so repo-sync can remove a delivered variant and keep an edited copy. If the run takes the same entry and selects the replacement for a source Git recognizes as renamed, repo-sync can remove the edited old copy too.

Central sync can retire the old caller at its known destination when a job there calls the reusable sync workflow. A mention in a comment or script is insufficient.

## The sync branch

Central sync skips a repo when its default branch pins a descendant of the delivery commit. If it cannot order the pins, it fails the run for that repo. If any sync branch commit beyond the base lacks a verified signature or has an author or committer other than the sync App, central sync leaves the pull request and its auto-merge setting alone. If that branch has no open pull request against the base, central sync fails the run for that repo. Central sync writes the branch only if the head still matches the commit it read. A caller run can replace a hand edit when it force-pushes.

Before deferring to a newer pin on an App-owned branch, central sync checks the whole diff against the base. It accepts delivered paths, workflows in both trees and removal of the old sync caller. Put the delivery marker on the first line of every new workflow, including workflows listed in the manifest. Once the base has the desired files, central sync can close a pull request whose branch the App still owns.

Central sync rechecks the default branch after rewriting the sync branch and again after opening or refreshing the pull request. If the default branch moved, central sync restores or removes the sync branch and stops. When the pull request has the desired files, central sync rechecks the base only if it plans to enable auto-merge.

Caller sync clears auto-merge before force-pushing a replacement. Central sync clears it after a successful branch update. Sync asks GitHub to enable auto-merge for the head it checked. When the guard runs, it turns off enabled auto-merge if someone other than the pull request's author pushed. A caller leaves auto-merge off if the pull request targets a different base or the run's local diff includes undelivered paths. Pin updates, retired copies, and package script changes limited to declared values count as delivery.
