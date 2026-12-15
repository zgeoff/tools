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

**agent-hooks** runs Claude Code and Codex hooks from one entry point to check skill requirements.

## Install

Take the `hook-start` entry of repo-sync to install the stub at `.claude/hooks/start.ts`. Run both
commands at the repo root so Bun can find the package from `.claude/hooks/`.

```sh
bun add -d @zgeoff/agent-hooks
bunx agent-hooks init
```

`agent-hooks init` adds one stub entry per event to `.claude/settings.json` and `.codex/hooks.json`.
It replaces legacy skill-gate hooks and keeps unrelated hooks. Run `agent-hooks init` again after
you change a tool gate.

Trust the project in the Codex CLI. Then open `/hooks` to review and trust each new or changed hook.

If the package still can't load after an automatic install fails, run `bun install` or
`bun install --frozen-lockfile` as a standalone Bash command from the repo root. Until the package
loads, the stub limits which commands the agent can run.

## Usage

Use `.claude/skill-gate.json` to require skills for edits to matching files.

```json
{
  "ignore": ["node_modules/", "dist/"],
  "gates": [
    { "match": "**/*.test.ts", "skills": ["testing", "project-testing"] },
    { "match": "**/*.md", "skills": ["docs-writing"] }
  ]
}
```

If an agent tries to edit `src/queue.test.ts` before loading `testing`, the gate denies the edit
and reports which skills the agent still needs.

After Codex compacts the session, reload required skills and reread required references before the
next gated action.

## Features

- **A skill gate:** denies edits and gated tool calls until the agent loads the required skills
  and reads the required references. After a Bash command runs, the gate can report changes to
  gated files.
- **Automatic install:** you can run hooks in a fresh worktree without running `bun install` first.
  Parallel hook calls share one install.
- **Fails closed:** when the package can't load, the stub allows only plain `cat`, `ls`, `pwd` and
  manual install commands on calls it checks.
- **Codex hooks:** Codex runs the same stub with `--harness codex`.
- **Invalid rules:** if the gate can't parse the rules file, it allows calls and warns on direct
  edits and gated tool calls. The gate is off when the repo has no rules file.

## Documentation

Look up any key in the [guide to writing skill-gate rules](../../docs/guides/skill-gate-rules.md).
