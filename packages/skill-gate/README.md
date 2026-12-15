<div align="center">
  <h1>@zgeoff/skill-gate</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/skill-gate"><img src="https://img.shields.io/npm/v/@zgeoff/skill-gate" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../agent-hooks/README.md">@zgeoff/agent-hooks</a>
  </p>
</div>

A package that forwards to `@zgeoff/agent-hooks`, which holds the skill gate.

`runSkillGate` runs the hooks of [`@zgeoff/agent-hooks`](../agent-hooks/README.md), whose first
handler is the skill gate, so an entry point that calls it keeps working. A gate denial exits 2 with
the reason on stderr, which Claude Code and Codex both take as a block.

## Install

Before you switch to `@zgeoff/agent-hooks`, enable the `hook-start` entry in repo-sync and merge the
pull request that adds `.claude/hooks/start.ts`. You need that file for `agent-hooks init` to
replace the old skill gate hook entries. Then run these commands at the repo root:

```sh
bun remove @zgeoff/skill-gate
bun add -d @zgeoff/agent-hooks
bunx agent-hooks init
```

## Documentation

See [what the skill gate denies](../agent-hooks/README.md#features).
