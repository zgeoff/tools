# Documentation

See how the shared files and packages in tools work and what to do when you contribute.

## Architecture

- Follow a [change to shared tooling](./architecture/overview.md) from hooks and CI through sync,
  releases and audit fixes.
- Trace [shared tooling versions](./architecture/shared-tooling-versions.md) as repo-sync updates
  workflow pins, workflows load scripts from their own revisions, and Renovate updates packages.
- See how [repo-sync](./architecture/repo-sync.md) uses the manifest, repo settings and existing
  files to decide what to replace or retire and when to hold a pull request.
- See how the slow-test picker finds a comparison base from
  [passing pushes on `main`](./architecture/passing-main-runs.md) and how repo-sync uses passing
  pushes to choose a commit to deliver.

## Guides

- Set the scripts and slow tests that CI runs in `.github/ci.yml`. Check the settings with
  `chex ci-plan --json`.
- [Type-check a repo](./guides/typecheck.md) in one compiler pass, with a second pass for browser
  code.
- Check the [peak memory budgets](./guides/memory-budgets.md) for a pre-push job and a test suite on
  each kind of host.
- Write [skill-gate rules](./guides/skill-gate-rules.md) for paths and tools, and check which
  mistakes skill-gate tolerates in the rules file.
- Set up [rig's browser lane](./guides/browser-lane.md) with its build script, page code and memory
  cap.
- Refuse imports of `testing/` packages from production with
  [an import-zones edge](./guides/testing-folder.md).
- Declare the [programs your `e2e/` tests run](./guides/e2e-programs.md) and find each command with
  `resolveProgram`.
- [Test a GitHub client](./guides/github-fake.md) against the fake in `@zgeoff/testing/github`.

## Runbooks

- [Set up a downstream repo](./runbooks/downstream-repo-setup.md) and opt in to the agent hooks and
  the pre-push baseline.

## Decisions

When a doc doesn't say why something is built as it is, look for a decision record here.

- Read [0001: A grant is a user row](./decisions/0001-a-grant-is-a-user-row.md) to see why
  `@zgeoff/mcp-auth` stores each grant as one better-auth `user` row with cascading deletes.
- Read [0002: Bearer tokens only](./decisions/0002-bearer-tokens-only.md) to see why
  `@zgeoff/mcp-auth` drops DPoP and refuses DPoP-bound tokens.
- Read [0003: The core shares the app's Kysely](./decisions/0003-the-core-shares-the-apps-kysely.md)
  to see why `@zgeoff/mcp-auth` runs on the app's own Kysely when the app has one.
- Read
  [0004: The clock interface lives in std](./decisions/0004-the-clock-interface-lives-in-std.md) to
  see why production code takes its clock from `@zgeoff/std` and why `sleep` resolves on abort.
- See why [agents install shared skills](./decisions/0007-agents-install-the-shared-skills.md)
  outside the repo.
- See why
  [fakes of outside services live in `@zgeoff/testing`](./decisions/0008-fakes-of-outside-services-live-in-testing.md).
- Read
  [0009: A replaced refresh token works again](./decisions/0009-a-replaced-refresh-token-works-again.md)
  to see why `@zgeoff/mcp-auth` keeps a grant when a replaced refresh token comes back.
