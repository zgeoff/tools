# Releasing

Releases run off `main` through [release-please](https://github.com/googleapis/release-please)
(manifest mode) and an OIDC npm publish through the reusable
[`npm-publish.yml`](./.github/workflows/npm-publish.yml). Both start from the `release` and
`publish` jobs of [`main.yml`](./.github/workflows/main.yml), which run after the tests of the same
run passed. No npm tokens live in CI. Decision record:
[#8](https://github.com/zgeoff/tools/issues/8).

The shared files under `sync/` reach each repo on every green `main` instead. See
[repo sync](./docs/architecture/repo-sync.md).

## Flow

Read [CI](./docs/architecture/ci.md) for the rest of `main.yml`. A release has two parts: the
`release` job keeps the release PR current and tags a merged one, and the `publish` job sends each
package version that npm lacks.

1. A `feat:` or `fix:` PR that touches `packages/<pkg>` merges to `main`, and the push starts a
   `Main` run. The run packs each public package in the `pack` job, which holds no credential, and
   uploads the tarballs with the SHA-256 of each.
2. After every other job of the run passed or was skipped, the `release` job runs. It sits in the
   `release` environment, which admits `main` alone, and a `release` queue keeps every waiting run.
   A schedule or a dispatch never reaches it.
3. The shared job runs in the `release` environment, so a caller that passes no `app-id` gets
   `vars.RELEASE_APP_ID` and `secrets.RELEASE_APP_PRIVATE_KEY` from it. The job mints the release
   App's token, then runs release-please, which opens or updates the release PR: a version bump per
   conventional-commit type, `CHANGELOG.md` and the manifest.
4. When the call opened or updated the PR, the job syncs `bun.lock` on the PR branch with
   [`run-sync-release-pr.ts`](./scripts/src/release/run-sync-release-pr.ts), because the lockfile
   records versions too. Then [`merge-release-prs.sh`](./scripts/src/merge-release-prs.sh) waits up
   to 15 minutes for every check on the PR's head, and for each check a ruleset on `main` requires,
   then merges the PR. GitHub creates a reusable workflow's checks only when the called workflow
   starts, so the script waits for a required check that has not appeared yet. When a check fails or
   the PR never becomes mergeable, it leaves the PR open with a warning, and the next push run tries
   again. When the checks run longer, it leaves the PR open, with auto-merge on when a ruleset on
   `main` requires every check still running. A person can merge the PR by hand instead.
5. Merging the release PR tags nothing by itself. The `Main` run of that merge, or of a later commit
   that contains it, tags it.
   [`run-pick-release-tag-mode.ts`](./scripts/src/release/run-pick-release-tag-mode.ts) tells
   release-please to skip the tag unless the newest untagged merge commit is the run's commit or an
   ancestor of it, so a tag never names a commit newer than the one tested. It looks for merged PRs
   with the pending `label` of `release-please-config.json`, or `autorelease: pending` when the
   config sets none. The tag names the merge commit, and the package holds the tested commit, which
   can be newer. The job's summary names both. The pinned release-please action reads the live
   branch again, so a release PR that merged after that decision can still get a tag at a newer
   commit. [`run-verify-release-tags.ts`](./scripts/src/release/run-verify-release-tags.ts) checks
   each tag after the call. For one that names a commit the tested one does not contain, it deletes
   the tag and its release, marks the release PR pending again and fails the job. That stops this
   run's publish, and the push run of that commit tests it, tags it and publishes the version that
   npm lacks.
6. The App token has no Workflows permission. The job does not check that the merge commit is
   `main`'s head, because GitHub still lets the App tag a commit after a later workflow change. When
   release-please fails to tag with `Resource not accessible by integration`, follow
   [Recover an untagged release PR](#recover-an-untagged-release-pr).
7. The `publish` job calls `npm-publish.yml` after `release` succeeded on a push, or on a recovery
   dispatch on `main`, which runs no `release`, as [Troubleshooting](#troubleshooting) says. The job
   there sets `environment: release`, downloads the tarballs, installs nothing and runs no package
   code. For each package,
   [`publish-npm-tarballs.sh`](./scripts/src/release/publish-npm-tarballs.sh) skips a version npm
   holds already, checks the tarball's SHA-256 against the list from the `pack` job, and runs
   `npm publish <tarball> --ignore-scripts --provenance --access public` under OIDC, from Node 26.
   The provenance names `main.yml` and the tested commit. A package that fails to publish does not
   keep the others from npm, and the job fails at the end. The next passed push run publishes
   whatever npm still lacks.
8. When a package publishes, a second job in `npm-publish.yml` tells Renovate through a
   `repository_dispatch` of type `first-party-published`, which `renovate.yml` runs on, with the
   token in the `RENOVATE_DISPATCH_TOKEN` secret of the `release` environment. Without the secret,
   it sends nothing.

Publish with npm, because `bun publish` cannot generate provenance statements yet
([oven-sh/bun#15601](https://github.com/oven-sh/bun/issues/15601), open; its
[docs](https://bun.com/docs/pm/cli/publish) say so, and Bun 1.4.4 refuses the flags). bun packs,
because it turns `catalog:` and `workspace:` ranges into exact versions. Never pack with npm.

Packages with `"private": true` are versioned but never packed. Internal `workspace:` dependents of
a released package get a patch bump automatically (`node-workspace` plugin).

## Hold a release

The release job leaves a held release PR open: a draft, or one labelled `autorelease: hold`. It
never marks the draft ready, removes the label, or turns on auto-merge for it, and release-please
keeps both when it updates the PR.

To hold a release:

1. Mark the release PR as a draft, or add the label:
   `gh pr edit <number> --add-label 'autorelease: hold'`. The first time, create the label:
   `gh label create 'autorelease: hold'`.
2. If the PR shows auto-merge as on, turn it off: `gh pr merge <number> --disable-auto`.

To release it:

1. Mark the PR ready for review, or remove the label:
   `gh pr edit <number> --remove-label 'autorelease: hold'`.
2. Merge it by hand, or let the release job merge it on the next push run once its checks pass.

## Recover an untagged release PR

Follow these steps when release-please failed to tag a merged release PR, for example with
`Resource not accessible by integration`, and every later run fails on the same commit until a
person tags it.

1. Read the release PR's merge commit and tags from the PR:
   `gh pr view <number> --json mergeCommit,body`.
2. Create each release at the merge commit, with its section of the package's `CHANGELOG.md` as the
   notes: `gh release create '<tag>' --target <merge commit> --title '<tag>' --notes-file <notes>`.
3. Mark the PR tagged, so release-please stops retrying it:
   `gh pr edit <number> --remove-label 'autorelease: pending' --add-label 'autorelease: tagged'`.
4. The next `Main` push run publishes the versions npm lacks. To publish at once, run
   `gh workflow run main.yml --ref main -f republish_paths='["<path>"]'`. Another repo runs its own
   ship step for the tag.

## One-time setup

### The release environment and the GitHub App

The `release` environment admits the `main` branch alone, and is never deleted: GitHub recreates a
deleted environment on its next use, with no branch rule. Only the jobs that set
`environment: release` read its credentials.

`GITHUB_TOKEN` events don't trigger workflows, so a release PR it creates gets no CI and its merge
would never start a `Main` run. The `release` job therefore uses a GitHub App token.

1. GitHub → Settings → Developer settings → GitHub Apps → New GitHub App. Name it anything (e.g.
   `zgeoff-release`), any homepage URL, uncheck "Active" under Webhook.
2. Repository permissions: Contents → Read and write, Pull requests → Read and write. Save, then
   install the App on `zgeoff/tools`.
3. Generate a private key (downloads a `.pem`). In the `release` environment, add:
   - variable `RELEASE_APP_ID` = the App ID
   - secret `RELEASE_APP_PRIVATE_KEY` = the `.pem` contents
   - secret `RENOVATE_DISPATCH_TOKEN` = a token that may send a `repository_dispatch` to
     `zgeoff/tools`, such as the App's installation token for that repo
4. Repo Settings → Actions → General → check "Allow GitHub Actions to create and approve pull
   requests".

### First publish of a new package (per package)

npm trusted publishing can't create a package that doesn't exist yet, so the first publish is
manual, then OIDC takes over. The
[npm-publish skill](https://github.com/zgeoff/skills/blob/main/skills/npm-publish/SKILL.md) in
zgeoff/skills holds the `npm-first-publish` helper and its steps:

1. Run `npm-first-publish check packages/<pkg>` from the repo root. It builds, packs and dry-runs
   the package, with no login, and saves a plan.
2. Hand the publisher `npm-first-publish`, which publishes the planned version from their machine.
3. Have the publisher run `npm-first-publish trust packages/<pkg>`, which adds the trusted
   publisher: repo `zgeoff/tools`, workflow `main.yml`, environment `release`.

From then on, CI publishes every version with no tokens.

## Troubleshooting

- Release job fails at `Mint GitHub App token`: the `release` environment lacks `RELEASE_APP_ID` or
  `RELEASE_APP_PRIVATE_KEY`, or the key is wrong. Fix it, as
  [The release environment and the GitHub App](#the-release-environment-and-the-github-app) says,
  then rerun the failed `Main` run, which tags and publishes.
- release-please fails with `Resource not accessible by integration`: follow
  [Recover an untagged release PR](#recover-an-untagged-release-pr).
- `npm publish` 404 or 403 on a package's first CI release: the trusted publisher isn't set for that
  package, or the first manual publish never happened. A publisher that names another workflow file
  or no environment is refused too.
- A recovery dispatch fails with `PATHS names no packed package`: `republish_paths` lists a folder
  that no public package has. Fix the path.
- The `publish` job fails with a SHA-256 mismatch: the downloaded tarball differs from the one the
  `pack` job packed. Rerun the whole run, never one job, so `pack` packs again.
- Tagged and GitHub-released but the npm publish failed: the next `Main` push run publishes it. To
  publish at once, run

  ```sh
  gh workflow run main.yml --ref main -f republish_paths='["packages/<pkg>"]'
  ```

  The run checks and packs `main`, then publishes the listed folders, and only on `main`. Versions
  already on the registry are skipped, so listing extra paths is safe.

- Version bumps feel off pre-1.0: intentional — `feat:` bumps patch and breaking changes bump minor
  until 1.0 (`bump-patch-for-minor-pre-major`, `bump-minor-pre-major`).
