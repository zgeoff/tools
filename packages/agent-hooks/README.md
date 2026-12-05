<div align="center">
  <h1>@zgeoff/agent-hooks</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/agent-hooks"><img src="https://img.shields.io/npm/v/@zgeoff/agent-hooks" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/guides/skill-gate-rules.md">Writing skill-gate rules</a>
  </p>
</div>

**agent-hooks** runs the Claude Code and Codex hooks of my repos from one entry point, and keeps an
agent off a file until it has read the rules for it.

## Install

Take the `hook-start` entry of repo-sync first, so the start-up stub lands in
`.claude/hooks/start.ts`. Then, at the repo root:

```sh
bun add -d @zgeoff/agent-hooks
bunx agent-hooks init
```

Install it at the repo root, so Bun finds it from `.claude/hooks/`. `agent-hooks init` adds one stub
entry per event to `.claude/settings.json` and `.codex/hooks.json`, and keeps every other hook. Run
it again after you change a tool gate. In Codex, open `/hooks` and trust the entries.

## Usage

Gate the files that need a skill, in `.claude/skill-gate.json`:

```json
{
  "ignore": ["node_modules/", "dist/"],
  "gates": [
    { "match": "**/*.test.ts", "skills": ["testing", "project-testing"] },
    { "match": "**/*.md", "skills": ["docs-writing"] }
  ]
}
```

An agent that edits `src/queue.test.ts` before it loads `testing` gets denied, with the skills it
still needs.

## Features

- **[A skill gate](../../docs/architecture/skill-gate.md):** denies an edit, or a call to a gated
  tool, until the session loads the skills and reads the references the rules name. It catches a
  Bash command that changed a gated file too.
- **[A stub that installs itself](../../docs/architecture/agent-hooks.md):** a fresh worktree needs
  no `bun install` first, and parallel hook calls share one install.
- **[Fails closed](../../docs/architecture/agent-hooks.md#failing-closed):** when the package can't
  load, the stub refuses every tool call but a read-only command.
- **[Codex too](../../docs/guides/skill-gate-codex.md):** the same stub runs under Codex with
  `--harness codex`.
- **Forgiving rules:** a rules file that doesn't parse warns and denies nothing. A repo with no file
  has no gate.

## Documentation

Read [writing skill-gate rules](../../docs/guides/skill-gate-rules.md) for every key.
