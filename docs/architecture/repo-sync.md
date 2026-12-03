# Repo sync

Repo sync copies shared files from tools into each downstream repo and keeps the copies current.
[`manifest.json`](../../sync/manifest.json) lists them as entries. A repo takes them as one pull
request on the branch `repo-sync/zgeoff-tools`, with one commit for each entry that changed, and the
pull request merges on green checks with no review, as [Auto-merge](#auto-merge) describes.

Two paths deliver the pull request. A repo that [`repos.json`](../../sync/repos.json) marks
`central: true` gets it from one run in this repo, as [Central sync](#central-sync) describes. A
repo marked `central: false` installs [`repo-sync.yml`](../../sync/src/repo-sync.yml), the stub that
calls the [repo-sync workflow](../../.github/workflows/repo-sync.yml), as
[Delivery to repos that are not central](#delivery-to-repos-that-are-not-central) describes. Every
repo is `central: false` until its flag is flipped, and the two paths never serve one repo.

## The sources

The entries name their sources under [`sync/src/`](../../sync/src/), and a source can sit elsewhere
in the repo. `sync/` is a private workspace, and its manifest sits at its root, because a run reads
it by path from a commit newer than its step scripts. Its `src/` holds the `repo-sync.yml` stub, the
[workflow callers](#workflow-callers), the [hooks](#hooks) and the
[knip runner](../runbooks/downstream-repo-setup.md#opting-in-to-the-knip-runner).

## Central sync

[`sync.yml`](../../.github/workflows/sync.yml) runs in this repo and syncs every central repo, so a
repo carries no sync workflow of its own. The run has three steps:

1. [`pick-central-sync-commit.ts`](../../scripts/src/repo-sync/pick-central-sync-commit.ts) picks
   the newest commit on `main` whose `Main` push run passed and that holds the sync script. It reads
   every page of the runs until one qualifies. When none does, it warns and the run syncs nothing.
   GitHub lists 1,000 runs per query, so past that it asks for runs created at or before the oldest
   one read. When the Actions API fails, or such a query returns no run it has not seen, it logs an
   error and exits 1.
2. The job checks out `main` with its whole history and zgeoff/skills for the
   [retired-file cleanup](#retired-files), moves to the picked commit and runs `bun install`. A run
   that `Main` triggers starts only for a push to `main` of this repo, since it holds the App's key.
3. [`run-central-sync.ts`](../../scripts/src/repo-sync/run-central-sync.ts) syncs the repos, with
   the commit in `SYNC_SHA`, the repos to sync in `REPOS`, the trigger in `EVENT`, and the sync
   App's client ID and private key from the `repo-sync` environment. Each repo's token is minted
   from that key for that repo alone, so a repo the App cannot reach fails by itself.

The run needs no checkout of any downstream repo. It reads a repo through the GitHub API, builds the
commits with the Git Data API, and moves the branch with GraphQL `updateRefs`, which names the head
it expects, so a push by a person between the read and the write makes the move fail. A tree that
GitHub truncates is read folder by folder, and a folder that is truncated too fails the repo.

### The registry

[`sync/repos.json`](../../sync/repos.json) maps each `owner/repo` to `central`, `include` and
`skip`, which take entry names as [Manifest entries](#manifest-entries) describes. Both sync paths
read it at the tip of `main`, whichever commit a run syncs, so a repo has one writer. It lists this
repo too, as `central: false`, so that the daily warning names only repos that nobody has placed. On
a daily run the sync lists every repo the App is installed on, across all its installations and
pages and archived repos included, and warns of each one the registry lacks.

`bun run check:sync` fails on:

- an `include` or `skip` name that the manifest lacks;
- an `include` name that is not an opt-in entry, or that `skip` lists too;
- a manifest entry that uses `build` or `scripts`, which the central run does not run.

It exits 2, with no fault list, on a registry or manifest that breaks its shape: a repo name that is
not `owner/repo`, a wrong type, or an `include` that lists a name twice. The run refuses the same
registry.

### Outcomes

Each repo ends in one outcome, which the run writes to the job summary. A failure in one repo leaves
the others to sync, and the run exits 1 once every repo has had its turn.

| Outcome   | Meaning                                                                                            | Writes                                  |
| --------- | -------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `current` | `main` holds every file, or `main` pins a commit newer than the synced one.                        | none                                    |
| `pending` | An open pull request already holds the desired files, or pins a newer commit.                      | text and auto-merge, or none            |
| `held`    | A person pushed to the branch, so the run leaves the branch and its pull request alone.            | none                                    |
| `updated` | The run wrote the commits, moved or created the branch, and opened or updated the pull request.    | branch, pull request, auto-merge        |
| `closed`  | `main` holds every file while a pull request is open, so the run closes it and removes the branch. | pull request, branch                    |
| `skipped` | The registry marks the repo `central: false`, or `REPOS` leaves it out.                            | none                                    |
| `failed`  | The repo could not be read or written, or a pin could not be ordered, or an entry failed.          | none, or what landed before the failure |

A pull request counts only when it targets the default branch. A pending pull request that holds the
desired files gets its title and body refreshed, and auto-merge turned on when it is off. One that
pins a newer commit gets no write, so the run never turns auto-merge back on for a diff it did not
check, and the run fails the repo when the branch's diff against `main` goes beyond:

- a file that the manifest delivers, other than a workflow that only the branch holds;
- a workflow that `main` and the branch both hold, which carries the pins;
- the old `repo-sync.yml` stub, which a newer commit may delete;
- a workflow that only the branch holds and whose first line is
  `# repo-sync delivers this file from zgeoff/tools`, since a newer commit can deliver a new
  workflow.

A write that finds a person's push leaves auto-merge as it was, and the repo is `held`. A write that
succeeds turns auto-merge off at once, because GitHub keeps it on through a push, and turns it on
again for the new head at the end. A branch with a commit the App did not write and no pull request
is `failed`. A commit is the App's only when its author and committer login are `<slug>[bot]` and
GitHub signed it, read across every page of the compare API.

A run that finds `main` moved after it read the pins fails the repo, so it never publishes older
pins. It checks `main` again after it writes the branch, and takes the branch back when `main`
moved. It checks once more after it opens the pull request, and removes the branch, which closes the
pull request, when `main` moved. No API checks `main` and writes the branch in one step, so a push
to `main` after the last check can still land. A sync pull request and a newer `main` both change
the same pin lines, so the pull request conflicts and neither auto-merge nor a person's merge button
can merge it.

### What the run writes

For a repo that is behind, the run applies each entry in manifest order to a copy of the tree of
`main`, makes one commit for each entry that changed a file, and makes a further commit that removes
the repo's old `repo-sync.yml` stub when it holds one. A file whose path reaches a symlinked folder
goes to the real path. An entry that fails fails the repo and writes nothing, since a pull request
with a missing entry would merge. The cleanup and block-stripper scripts run on a scratch folder
that holds only the files they may remove, and the cleanup touches nothing outside it.

Every call to a tools workflow in the repo's `.github/workflows/`, comments aside, moves to
`SYNC_SHA` with a `# main` comment. A run that has nothing else to write opens a pull request that
only moves pins when a file that a pin decides differs between the repo's pin and `SYNC_SHA`. A run
older than a pin on `main` is `current`, and one older than a pin on the open pull request's branch
is `pending`, so runs may arrive in any order. The run orders pins with the checkout's git history,
and a pin the history does not hold fails the repo.

### Moving a repo to central

Flip the repos one at a time, with `zgeoff/llm` as the canary. A repo's old stub keeps its
`schedule` and `workflow_dispatch` triggers until the central run's deletion pull request merges.
Per repo:

1. Install the sync App on the repo, with contents, pull requests and workflows write access.
2. Disable the repo's `Repo sync` workflow in its Actions settings.
3. Set `central` to `true` for the repo in `sync/repos.json`, and merge that to `main`.
4. Wait for the next central run, and check that the repo's outcome is `updated` or `current`.
5. Wait for the repo's first sync pull request, which deletes the old stub, to merge green. Move the
   next repo only then.

## Delivery to repos that are not central

A `Main` push run on `main` that passes starts
[sync-dispatch](../../.github/workflows/sync-dispatch.yml). It diffs `main` from the green commit
before that run's commit up to the newest green commit. When the diff touches the manifest, a source
it lists, or a file whose content a repo's pin decides, it sends the event `zgeoff-tools-sync`, with
the commit in `client_payload.sha`, to every repo the App can reach and `repos.json` marks
`central: false`.

Each such repo pins every call to a tools workflow to one commit on `main`, with a `# main` comment,
and Renovate never moves these refs. The stub passes the dispatched commit as the workflow's `ref`
input, and the run refuses a `ref` that is not a commit on `main` of tools, because anyone who can
push to the repo can send a dispatch. A pin decides the content of each reusable workflow, the chex
release that `bun-checks.yml` runs, the two files its first step downloads, and each step script
with every file it imports. A run from any other trigger syncs the newest green commit, or the
pinned commit, which delivers nothing, when the Actions API fails. A run older than a pin on the
repo's `main` or open sync pull request changes nothing, and a run that cannot order those pins
fails.

The block stripper and the retired-file cleanup run from the synced commit, through stubs at
`scripts/remove-excluded-blocks.sh` and `scripts/remove-retired-sync-files.sh` that every pin has.
Apart from those two, the step scripts come from the pinned commit, never from `ref`, so a script
change reaches a repo once its next sync pull request merges, and an entry with a manifest key those
scripts do not read fails. When the open sync pull request has a failing check and is a day old, the
alarm job opens one issue for it with the repo's own token, so the stub grants `issues: write`,
`pull-requests: read`, `checks: read`, `statuses: read` and `actions: read`.

## Manifest entries

An entry holds:

- `name`: the name that `skip` and `include` take, and that appears in the entry's commit subject.
- `description`: one line, which the pull request body carries.
- `files`: `source` (a path in this repo), `target` (a path in the downstream repo), an optional
  `mode` such as `0755`, and an optional `except`, the `owner/repo` names of the repos that never
  receive the file. The sync copies each file verbatim, except that a workflow target's calls to
  `zgeoff/tools` workflows move to the commit the run syncs from, and a Markdown target loses the
  blocks that need a file the repo does not receive.
- `optIn` (optional): `true` delivers the entry only to a repo that lists it in `include`, or that
  takes an entry whose `needs` names it.
- `needs` (optional): the names of the entries that a repo taking this entry takes too, other than
  an entry the repo lists in `skip`. A run refuses a name that is no entry of the manifest.
- `build` and `scripts` (optional): a bash command that the per-repo workflow runs after the copy,
  and the `package.json` scripts it writes. The central run refuses an entry that holds either.
- `packages` (needed when a code file of the entry imports a package): each npm package that the
  entry's files import, which a repo that takes the entry must list in its `package.json`.
  `scripts/src/check-sync-manifest.sh` fails on an import of any package this field does not list,
  other than a `node:` or `bun` module.

A target under `.github/workflows/` needs the line `repo-sync delivers this file from zgeoff/tools`
in its source. Without it, the sync never overwrites a workflow file the repo wrote itself.

For a file that fits only some repos, list the other repos in its `except`. Put every link to it in
the entry's Markdown files between `<!-- repo-sync needs ./references/rust.md -->` and
`<!-- repo-sync end -->`, with a path relative to the Markdown file. The sync removes the block for
an excepted repo, so write the text outside it to read whole without it.
`scripts/src/check-sync-manifest.sh` fails on a link to an excepted file outside its block.

The sync leaves an excepted file in place, so a repo that holds a copy from before its `except`
removes it itself.

## Workflow callers

Files under [`workflow-callers/`](../../sync/src/workflow-callers/) are short workflows that each
call a reusable workflow in this repo. Each is an opt-in entry, except `workflow-repo-sync-guard`,
because every sync pull request [merges on its own](#auto-merge), and `workflow-pr-body` and
`workflow-pr-title`, which run [the PR-body and PR-title checks](pr-body-check.md). A caller reads
repo-specific values from repo variables, which its header comment names. `workflow-pr` delivers
[`pr-checks.yml`](../../sync/src/workflow-callers/pr-checks.yml), which calls `checks.yml` and
`pr-gate.yml`, to the `pr.yml` that `workflow-bun-pr` writes, so a repo lists one of the two.

## Hooks

Files under [`hooks/`](../../sync/src/hooks/) are agent hooks, delivered as opt-in entries to
`.claude/hooks/`. `hook-start` delivers the start-up stub that runs the hooks from
[`@zgeoff/agent-hooks`](../../packages/agent-hooks/README.md), as [Agent hooks](./agent-hooks.md)
describes. The `skill-gate-rules` entry delivers the gate's rules to `.claude/skill-gate.json` in
each repo that its `except` list leaves out, as
[The shared rules](../guides/skill-gate-rules.md#the-shared-rules) describes.

## Retired files

A file that an earlier manifest delivered and the current one no longer lists is retired, and the
sync deletes the repo's copy in its own commit, `retired-files`. It deletes a copy only when the
copy matches a version of a source that tools delivered to that path, so a file the repo wrote
itself or edited after the sync stays. A renamed file is the exception: when its source moved to a
source that the same entry still delivers, and the run wrote the new target, the old copy goes even
when the repo edited it. git's rename detection finds the move in this repo's history, so a run
needs the full history.

A retired file stays when its entry is still in the manifest and the run did not sync it, when the
repo lists its entry in `skip` after the manifest dropped it, and when its path reaches a current
target's file, or a file outside the working directory, through a symlink.

A retired copy of a skill from zgeoff/skills stays in a run with no checkout of that repo, as the
per-repo workflow runs. The central run checks out zgeoff/skills at the last commit that tools
pinned, so it deletes a copy of text that tools delivered, never one that tools did not. Repo-sync
delivers no skill: each agent loads the shared skills from its own install.

## Auto-merge

The sync turns on GitHub's auto-merge, with a squash, for the pull request it opens or updates, so
the pull request merges once the repo's required checks pass without a review, since tools already
reviewed its files. It does so only when the pull request merges into the branch the run synced
from, and the branch changes nothing but the targets the run copied, the retired copies it removed,
and `package.json` changed only by the scripts an entry's `scripts` field declares. On any other
change it warns and leaves auto-merge off, and the pull request waits for review, as it does in a
repo whose settings disallow auto-merge or whose rules require no check. Auto-merge binds to the
head commit that the run checked.

GitHub keeps auto-merge on through a later push by anyone with write access, so the sync turns it
off as soon as it moves the branch. The `workflow-repo-sync-guard` entry delivers a workflow that
turns it off on each push to the sync branch by anyone but the repo-sync App. The guard races the
repo's required checks: a check that passes on the pushed commit before the guard runs lets GitHub
merge it.
