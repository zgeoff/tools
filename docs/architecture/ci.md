# CI of this repo

This repo runs its own CI from the same shared workflows that the other zgeoff repos call. It calls
each by local path, `./.github/workflows/<name>.yml`, except the PR gate, as
[Pull requests](#pull-requests) says. Two files hold it: `pr.yml` for each pull request, and
`main.yml` for each merge. [`.github/ci.yml`](../../.github/ci.yml) lists the package scripts that
both run, and when each slow test runs.

## Pull requests

[`pr.yml`](../../.github/workflows/pr.yml) has three jobs:

- `checks` calls `checks.yml`, which runs the shared checks, then each script in `ci.yml`, with a
  read-only token.
- `renovate-config` validates the shared Renovate preset.
- `pr` calls `pr-gate.yml` at a pinned commit, as
  `zgeoff/tools/.github/workflows/pr-gate.yml@<commit>`, never by local path, so a pull request that
  changes the gate or its scripts cannot run them with its write token. It needs every other job,
  runs even when one failed, and holds the only `pull-requests: write` token. Its check,
  `pr / checks`, is the one the ruleset requires.

The three test lanes, `test:browser`, `test:e2e` and `test:host`, never run on a pull request.

## Main run

[`main.yml`](../../.github/workflows/main.yml) is named `Main`, since [repo sync](./repo-sync.md)
and `audit-fix` match that name. It runs on each push to `main`, on a daily schedule and on a
dispatch. Pushes queue in one concurrency group and are never cancelled. The schedule and each
dispatch get a group of their own, so none replaces a waiting push run.

1. `pick-tests` reads `slow-tests` in `ci.yml` and outputs which tests run. `checks` repeats the
   checks of a pull request.
2. `renovate-config`, `pack`, `test-browser`, `test-e2e` and `test-host` each need `pick-tests` and
   `checks`, and run when `pick-tests` lists them. Each starts as `always`, so it runs on every run
   until its files are known.
3. On a push, `release` runs after every one of those jobs passed or was skipped, then `publish`.
   [RELEASING.md](../../RELEASING.md) describes both.

A dispatch can run `main.yml` on any branch, with `-f tests='test-e2e'` to name the tests. A
dispatch with `republish_paths` set runs only the checks and `pack`, and publishes only from `main`.
It publishes even when no release tag points at `main`'s head, which a push run never does.

Only a push run on `main` counts as a passed commit: repo sync, `pick-tests` and the release read
it.

## Credentials

Every production credential lives in the `release` environment, and only a job that sets
`environment: release` can read one, since GitHub hands an environment's secrets only to a job in
that environment. `main-workflow.test.ts` fails when a job outside that environment uses the release
App's secrets or the Renovate dispatch token. The `publish` job can't set an environment, because it
calls a workflow. It passes the secrets on with `secrets: inherit`, and the jobs inside
`npm-publish.yml` set `environment: release`, so they read them. The job in `release-assets.yml`
reads no secret, and sets `environment: release` only so that `main` alone can attach files to a
release.
