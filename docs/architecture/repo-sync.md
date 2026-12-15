# Repo sync

Repo-sync proposes changes to shared files in a receiving repo. It can skip replacing or removing an
existing file. If you push to the sync branch by hand, the pull request can stay open for review.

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
sync uses the receiving repo's default branch as its base and puts the proposed changes on the sync
branch.

See [Passing main runs](./passing-main-runs.md) for how repo-sync picks a delivery commit. For which
workflow pins it updates and which revision supplies its scripts, see
[Shared tooling versions](./shared-tooling-versions.md).

## Entry selection

Central sync writes through the GitHub API. The dispatched workflow writes from the receiving repo.
Both jobs choose repos from the registry at the fetched tip of tools `main`. If you set `central`
for a repo, set `include` and `skip` in the registry. If your repo is registered with `central` off,
set `include` and `skip` in the calling workflow. Repo-sync dispatches the workflow only to
registered repos with `central` off.

Repo-sync reads the manifest at the delivery commit. It selects default entries outside `skip` and
opt-in entries in `include`, then follows `needs`. Repo-sync stops following a chain of dependencies
when it reaches an entry in `skip`. Outside `.github/workflows/`, repo-sync strips marked Markdown
blocks that depend on files you exclude with `except`.

Put only opt-in entries in `include`. Keep each entry in at most one of `include` and `skip`. Use
`needs` to refer to entries in the manifest. Repo-sync checks for duplicate destinations after
selection and `except`, so mutually exclusive entries can share a destination.

## Existing files

Repo-sync copies source content and sets the destination's file mode from the manifest. Repo-sync
protects jobs you write in the receiving repo by checking for the delivery marker or a call to the
same reusable tools workflow path as the source. Central sync skips this check if the resolved
destination is missing or is a symlink. If you edit a marked workflow, repo-sync can still replace
it.

Repo-sync blocks the whole entry when it finds a workflow conflict. The caller workflow can fail
after it publishes some entries. For example, its pinned scripts can fail to read a selected entry's
manifest keys. Central sync plans the whole repo before writing its branch, so a planning failure
prevents partial delivery. `bun run check:sync` rejects `build` and `scripts` because central sync
prepares file changes without running builds.

## Retired copies

During cleanup, repo-sync keeps destinations in the current manifest, even when an old path resolves
to one of those destinations through a linked folder. Repo-sync keeps a retired file if the run
skips any entry that once delivered the file. Repo-sync keeps the file if any entry that once
delivered it is still in the manifest and the run leaves that entry out.

Use a full source checkout because repo-sync compares existing files with source history during
cleanup. Follow the copy rules when comparing files so repo-sync can remove the versions it
delivered and keep edited copies. If Git recognizes a source file as renamed and the run selects its
replacement in the same entry, repo-sync can remove the edited copy at the old path.

Central sync can remove the old caller from its known destination if one of its jobs calls the
reusable sync workflow. Central sync ignores mentions in comments and scripts.

## The sync branch

Central sync skips a repo when its default branch pins a descendant of the delivery commit. If
central sync cannot put the pinned commits in order, it fails the run for that repo. If any commit
on the sync branch beyond the base lacks a verified signature or has someone other than the sync App
recorded as its author or committer, central sync leaves the pull request and its auto-merge setting
alone. If that branch has no open pull request against the base, central sync fails the run for that
repo. Central sync writes the branch only if it still points to the commit central sync read. If you
edit the sync branch by hand, the caller workflow can replace your change when it force-pushes.

Before deferring to a newer pin on a branch the sync App owns, central sync checks the whole diff
against the base. Central sync accepts paths it delivered, workflows present on both branches, and
removal of the old sync caller. Put the delivery marker on the first line of every new workflow,
including workflows listed in the manifest. Once the base has the desired files, central sync can
close a pull request whose branch the App still owns.

Central sync rechecks the default branch after rewriting the sync branch and again after opening or
refreshing the pull request. If the default branch moved, central sync restores or removes the sync
branch and stops. When the pull request has the desired files, central sync rechecks the base only
if it plans to enable auto-merge.

The caller workflow clears auto-merge before force-pushing a replacement. Central sync clears it
after a successful branch update. Repo-sync asks GitHub to enable auto-merge for the commit it
checked at the head of the sync branch. When the guard runs, it turns off auto-merge if someone
other than the pull request's author pushed. The caller workflow leaves auto-merge off if the pull
request targets a different base or the local diff includes paths the run didn't deliver. The caller
workflow treats pin updates, retired copies and changes that set package scripts only to their
declared values as delivery.
