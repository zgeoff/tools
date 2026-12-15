# Repo sync

Repo-sync proposes changes to shared files in a receiving repo. Existing files can block
replacements or removals. If you push to the sync branch by hand, the pull request can stay open for
review.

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

A manifest entry groups source files and their destinations and can depend on other entries. Central
sync uses the receiving repo's default branch as its base. The sync branch carries the proposed
changes.

See [Passing main runs](./passing-main-runs.md) for where the delivery commit comes from. See
[Shared tooling versions](./shared-tooling-versions.md) for which workflow pins sync moves and which
revision supplies the sync scripts.

## Entry selection

Central sync writes through the GitHub API. The dispatched workflow writes from the receiving repo.
Central sync and the job that dispatches the workflow choose repos from the registry at the
fetched tip of tools `main`. For repos marked `central`, set `include` and `skip` in the registry.
Repo-sync dispatches the workflow only to registered repos with `central` off. For those repos,
set `include` and `skip` in the calling workflow.

Repo-sync reads the manifest at the delivery commit. It selects unskipped defaults and opt-in
entries in `include`, then follows `needs`. An entry in `skip` stops that chain. Outside
`.github/workflows/`, repo-sync strips marked Markdown blocks that need a file left out by `except`.

Put only opt-in entries in `include`, keep `include` and `skip` disjoint, and use `needs` to refer
to entries in the manifest. Repo-sync checks for duplicate destinations after selection and
`except`, so mutually exclusive entries can share a destination.

## Existing files

Repo-sync copies source content and sets the destination's file mode from the manifest. To protect
jobs you write in the receiving repo, repo-sync checks for the delivery marker or a reusable tools
workflow path shared with the source. Central sync skips this check if the resolved destination is
missing or is a symlink. If you edit a marked workflow, repo-sync can still replace it.

Repo-sync blocks the whole entry when it finds a workflow conflict. The caller workflow can publish
some entries and then fail, including when its pinned scripts cannot read a selected entry's
manifest keys. Central sync plans the whole repo before writing its branch, so a planning failure
prevents partial delivery. `bun run check:sync` rejects `build` and `scripts` because central sync
prepares file changes without running builds.

## Retired copies

During cleanup, repo-sync keeps destinations in the current manifest, even if a retired path reaches
them through a linked folder. Repo-sync keeps a retired file if the run skips any entry that once
delivered the file. It also keeps the file if any entry that delivered it still appears in the
manifest and the run doesn't select that entry.

Use a full source checkout because repo-sync compares existing files with source history during
cleanup. Keep that comparison aligned with the copy rules so repo-sync can remove delivered variants
and keep edited copies. If Git recognizes a source file as renamed and the run selects its
replacement in the same entry, repo-sync can remove the edited copy at the old path.

Central sync can retire the old caller at its known destination when a job there calls the reusable
sync workflow. Central sync ignores mentions in comments and scripts.

## The sync branch

Central sync skips a repo when its default branch pins a descendant of the delivery commit. If
central sync cannot order the pins, it fails the run for that repo. If any sync branch commit beyond
the base lacks a verified signature or lists someone besides the sync App as author or committer,
central sync leaves the pull request and its auto-merge setting alone. If that branch has no open
pull request against the base, central sync fails the run for that repo. Central sync writes the
branch only if the head still matches the commit it read. If you edit the sync branch by hand, the
caller workflow can replace your change when it force-pushes.

Before deferring to a newer pin on a branch the sync App owns, central sync checks the whole diff
against the base. It accepts delivered paths, workflows in both trees and removal of the old sync
caller. Put the delivery marker on the first line of every new workflow, including workflows listed
in the manifest. Once the base has the desired files, central sync can close a pull request whose
branch the App still owns.

Central sync rechecks the default branch after rewriting the sync branch and again after opening or
refreshing the pull request. If the default branch moved, central sync restores or removes the sync
branch and stops. When the pull request has the desired files, central sync rechecks the base only
if it plans to enable auto-merge.

The caller workflow clears auto-merge before force-pushing. Central sync clears existing auto-merge
after a successful branch update. Repo-sync asks GitHub to enable auto-merge for the head it
checked. If someone other than the pull request's author pushed, the guard turns off auto-merge when
it runs. The caller workflow leaves auto-merge off if the pull request targets a different base or
the local diff includes paths the run didn't deliver. The caller workflow treats pin updates,
retired copies and package script changes limited to declared values as delivery.
