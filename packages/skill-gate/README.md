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

**`@zgeoff/skill-gate`** forwards calls to `@zgeoff/agent-hooks`, which implements the skill gate.

If your hook entry point calls `runSkillGate`, you can keep that call. `runSkillGate` runs the
hooks from [`@zgeoff/agent-hooks`](../agent-hooks/README.md), starting with the skill gate. When the
skill gate denies a call, the hook writes the reason to stderr and exits with code 2. Claude Code
and Codex both block the call.

## Install

Before you switch to `@zgeoff/agent-hooks`, enable the `hook-start` entry in repo-sync and merge the
pull request that adds `.claude/hooks/start.ts`. You need that file for `agent-hooks init` to
replace the old skill gate hook entries. Then run the migration commands from the repo root.

```sh
bun remove @zgeoff/skill-gate
bun add -d @zgeoff/agent-hooks
bunx agent-hooks init
```

## Documentation

See [what the skill gate denies](../agent-hooks/README.md#features).
