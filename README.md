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

**tools** is a monorepo for developer tooling, shared configuration and utilities.

## Quick start

Run `bun install` from the repo root.

## What's inside

### Config

- Use [`@zgeoff/oxlint-config`](./packages/oxlint-config) for strict oxlint categories, house-style
  rules and a custom plugin.
- Use [`@zgeoff/oxfmt-config`](./packages/oxfmt-config) for shared formatting options and groups for
  sorting imports.
- Use [`@zgeoff/tsconfig`](./packages/tsconfig) for strict TypeScript configs for Bun, including a
  React variant.
- Use [`@zgeoff/commitlint-config`](./packages/commitlint-config) for Conventional Commits with a
  lowercase header of 72 characters or fewer.

### Checks and hooks

- [`@zgeoff/chex`](./packages/chex) runs shared docs and repo checks and ships a pre-push baseline.
- Use [`@zgeoff/agent-hooks`](./packages/agent-hooks) for Claude Code and Codex hooks, including the
  skill gate.
- [`@zgeoff/skill-gate`](./packages/skill-gate/README.md) forwards legacy skill gate calls to
  `@zgeoff/agent-hooks`.
- [`@zgeoff/format-codemod`](./packages/format-codemod) splices blank lines into TypeScript source.
- [`@zgeoff/diet`](./packages/diet) runs a command under a memory cap and reports peak memory use
  and any out-of-memory kills.

### Tests

- With [`@zgeoff/rig`](./packages/rig), declare a repo's limits once and run every test lane.
- Drive a real program from a Bun test with [`@zgeoff/testing`](./packages/testing). Run the program
  in a terminal or as a process.
- Use [`@zgeoff/bun-test-extended`](./packages/bun-test-extended) to get jest-extended matchers and
  their failure messages in `bun test`.
- Use [`@zgeoff/bun-test-react`](./packages/bun-test-react) for React preloads in `bun test`,
  including happy-dom, jest-dom and cleanup after each test.

### Libraries

- Use [`@zgeoff/std`](./packages/std) for small TypeScript helpers with no dependencies.
- Use [`@zgeoff/kysely-bun-sqlite`](./packages/kysely-bun-sqlite) as a Kysely dialect for
  `bun:sqlite`.
- Use [`@zgeoff/mcp-auth`](./packages/mcp-auth) to add an OAuth server with passkey sign-in to your
  app's MCP route.
- [`@zgeoff/storyboard`](./packages/storyboard) turns one JSX scene into animated README SVGs.
- [`@zgeoff/gunshi-schema`](./packages/gunshi-schema) builds gunshi flags from the JSON Schema for a
  command's input.
- [`@zgeoff/orpc-cli`](./packages/orpc-cli) builds a gunshi CLI from an oRPC contract, with one
  command per procedure.
- Find the JSON Schema for a release's `release.json` in
  [`@zgeoff/release-manifest`](./packages/release-manifest).

### Repo sync

- [Repo-sync](./docs/architecture/repo-sync.md) copies files from [`sync/`](./sync) into registered
  repos.

We publish each package to npm.
