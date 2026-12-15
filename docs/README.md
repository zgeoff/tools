# Documentation

The docs of tools: how its shared files and packages work, and the steps a contributor follows.

## Architecture

- Follow a [change to shared tooling](./architecture/overview.md) from hooks and CI through sync, releases and audit fixes.
- Trace [shared tooling versions](./architecture/shared-tooling-versions.md) through repo-sync's workflow pin updates, scripts loaded from the workflow's own revision, and Renovate's package updates.
- See how [repo-sync](./architecture/repo-sync.md) uses the manifest, repo settings and existing files to decide what to replace or retire and when to hold a pull request.
- Learn how [passing pushes on `main`](./architecture/passing-main-runs.md) give the slow-test picker a comparison base and repo-sync a commit to deliver.

## Guides

- [CI settings](./guides/ci-settings.md): write `.github/ci.yml`, the scripts and slow tests a
  repo's CI runs, and check it with `chex ci-plan --json`.
- [Memory budgets](./guides/memory-budgets.md): the peak memory a pre-push job and a test suite keep
  to on each kind of host.
- [Writing skill-gate rules](./guides/skill-gate-rules.md): path gates, tool gates, and the mistakes
  in a rules file that the gate tolerates.
- [Setting up the browser lane](./guides/browser-lane.md): adopt rig's browser lane, its build
  script, page code and memory cap.
- [Programs in e2e tests](./guides/e2e-programs.md): declare the programs an `e2e/` folder runs, and
  find each one's command with `resolveProgram`.
- [Benchmarks and evaluations](./guides/benchmarks-and-evals.md): `defineBench`, `rig bench` and
  `rig eval`.
- [The test layout](./guides/test-layout.md): the faults `chex test-layout` reports and how to fix
  each.
- [Testing a program with @zgeoff/testing](./guides/testing-package.md): drive a program in a
  terminal, run it to its exit, or start it and wait until it is ready.
- [Gating Codex edits](./guides/skill-gate-codex.md): register the skill gate as a Codex hook, and
  how the gate counts loads there.

## Runbooks

- [Setting up a downstream repo](./runbooks/downstream-repo-setup.md): wire a repo up, and opt in to
  the agent hooks and the pre-push baseline.

## Decisions

- [0001: A grant is a user row](./decisions/0001-a-grant-is-a-user-row.md): why `@zgeoff/mcp-auth`
  stores each grant as one better-auth `user` row, with cascading deletes.
- [0002: Bearer tokens only](./decisions/0002-bearer-tokens-only.md): why `@zgeoff/mcp-auth` drops
  DPoP and refuses DPoP-bound tokens.
- [0003: The core shares the app's Kysely](./decisions/0003-the-core-shares-the-apps-kysely.md): why
  `@zgeoff/mcp-auth` runs on the app's own Kysely when the app has one.
- [0004: The clock interface lives in std](./decisions/0004-the-clock-interface-lives-in-std.md):
  why production code takes its clock from `@zgeoff/std`, and why `sleep` resolves on abort.
- [0005: Fetch mocking uses msw 3](./decisions/0005-fetch-mocking-uses-msw-3.md): why every repo
  mocks `fetch` through one msw 3 network with the `fetch/web` interceptor.
- [0006: Skills live in .agents/skills](./decisions/0006-skills-live-in-agents-skills.md): why every
  repo keeps its skills in `.agents/skills/` and links `.claude/skills` to it.
- See why [agents install shared skills](./decisions/0007-agents-install-the-shared-skills.md) outside the repo.

## Designs

- Trace [oRPC procedures from contract to CLI command](./design/orpc-cli.md).
