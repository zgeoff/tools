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

- **Config:** [`oxlint-config`](./packages/oxlint-config),
  [`oxfmt-config`](./packages/oxfmt-config), [`tsconfig`](./packages/tsconfig),
  [`commitlint-config`](./packages/commitlint-config).
- **Checks and hooks:** [`chex`](./packages/chex), [`agent-hooks`](./packages/agent-hooks),
  [`format-codemod`](./packages/format-codemod), [`diet`](./packages/diet).
- **Tests:** [`rig`](./packages/rig), [`testing`](./packages/testing),
  [`bun-test-extended`](./packages/bun-test-extended),
  [`bun-test-react`](./packages/bun-test-react).
- **Libraries:** [`std`](./packages/std), [`kysely-bun-sqlite`](./packages/kysely-bun-sqlite),
  [`mcp-auth`](./packages/mcp-auth), [`storyboard`](./packages/storyboard),
  [`release-manifest`](./packages/release-manifest).
- **Repo sync:** [`sync/`](./sync) holds the files that
  [repo-sync](./docs/architecture/repo-sync.md) copies into every other repo.

Each package lives in [`packages/`](./packages) with its own README, and publishes to npm as
`@zgeoff/<name>`.
