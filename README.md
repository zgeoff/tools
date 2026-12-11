<div align="center">
  <h1><img src="assets/tools.png" alt="tools" width="240"></h1>

  <p>
    <a href="https://github.com/zgeoff/tools/actions/workflows/main.yml"><img src="https://github.com/zgeoff/tools/actions/workflows/main.yml/badge.svg" alt="Main workflow status"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./AGENTS.md">Agent guidelines</a> •
    <a href="./docs/architecture/repo-sync.md">Repo sync</a> •
    <a href="./RELEASING.md">Releasing</a>
  </p>
</div>

tooling, configuration, and utils monorepo.

## What's inside

### Config

- [`@zgeoff/oxlint-config`](./packages/oxlint-config): strict oxlint categories, house-style rules
  and a custom plugin.
- [`@zgeoff/oxfmt-config`](./packages/oxfmt-config): house formatting options and import-sort
  groups.
- [`@zgeoff/tsconfig`](./packages/tsconfig): strict TypeScript configs for Bun, with a React
  variant.
- [`@zgeoff/commitlint-config`](./packages/commitlint-config): Conventional Commits with a
  lower-case header of 72 characters or fewer.

### Checks and hooks

- [`@zgeoff/chex`](./packages/chex): every shared docs and repo check, and the pre-push baseline
  that runs them.
- [`@zgeoff/agent-hooks`](./packages/agent-hooks): the Claude Code and Codex hooks, with the skill
  gate.
- [`@zgeoff/format-codemod`](./packages/format-codemod): blank-line padding for TypeScript, by text
  splice.
- [`@zgeoff/diet`](./packages/diet): runs a command under a memory cap, and reports its peak and any
  OOM kills.

### Tests

- [`@zgeoff/rig`](./packages/rig): runs every test lane of a repo from one declaration of its
  limits.
- [`@zgeoff/testing`](./packages/testing): drives a real program from a Bun test, in a terminal or
  as a process.
- [`@zgeoff/bun-test-extended`](./packages/bun-test-extended): jest-extended matchers for
  `bun test`, with working failure messages.
- [`@zgeoff/bun-test-react`](./packages/bun-test-react): `bun test` preloads for React: happy-dom,
  jest-dom and per-test cleanup.

### Libraries

- [`@zgeoff/std`](./packages/std): small, dependency-free TypeScript helpers.
- [`@zgeoff/kysely-bun-sqlite`](./packages/kysely-bun-sqlite): a Kysely dialect for `bun:sqlite`.
- [`@zgeoff/mcp-auth`](./packages/mcp-auth): an OAuth server for an app's MCP route, with passkey
  sign-in.
- [`@zgeoff/storyboard`](./packages/storyboard): animated README SVGs from one JSX scene.
- [`@zgeoff/gunshi-schema`](./packages/gunshi-schema): gunshi flags from the JSON Schema of a
  command's input.
- [`@zgeoff/orpc-cli`](./packages/orpc-cli): a gunshi CLI from an oRPC contract, with one command
  per procedure.
- [`@zgeoff/release-manifest`](./packages/release-manifest): the JSON Schema of a release's
  `release.json`.

### Releases

- [`@zgeoff/stork`](./packages/stork): the release steps that run in a repo's own CI jobs, such as
  turning the workspace into a `-next` build of the pending release.

### Repo sync

- [`sync/`](./sync): the files that [repo-sync](./docs/architecture/repo-sync.md) copies into every
  other repo.

Each package publishes to npm.
