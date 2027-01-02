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
entry per event to `.claude/settings.json` and `.codex/hooks.json`. It removes entries that call
`.claude/hooks/skill-gate/skill-gate.ts` and keeps unrelated hooks. Run it again after you change a
tool gate.

Trust the project in the Codex CLI. Then open `/hooks` to review and trust each new or changed hook.

If the package still can't load after an automatic install fails, run `bun install` or
`bun install --frozen-lockfile` as a standalone Bash command from the repo root. Until the package
loads, the stub limits which commands the agent can run.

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

After Codex compacts the session, reload required skills and reread required references before the
next gated action.

## Features

- **A skill gate:** denies an edit, or a call to a gated tool, until the session loads the skills
  and reads the references the rules name. It catches a Bash command that changed a gated file too.
- **A PR gate:** refuses a bare `gh pr create`, or a `gh pr edit` that sets a title or a body, and
  prints the `chex pr` command to run instead, which checks them first. It acts only in a repo whose
  installed `@zgeoff/chex` has `chex pr`, and it allows the call when it can't tell.
- **A stub that installs itself:** a fresh worktree needs no `bun install` first, and parallel hook
  calls share one install.
- **Fails closed:** when the package can't load, the stub allows only plain `cat`, `ls`, `pwd` and
  manual install commands on calls it checks. While a merge, rebase, cherry-pick or revert is
  unfinished, it also allows an edit and the plain `git` commands that resolve a conflict, such as
  `git add`.
- **Codex hooks:** Codex runs the same stub with `--harness codex`.
- **Forgiving rules:** a rules file that doesn't parse warns and denies nothing. A repo with no file
  has no gate.

## Documentation

Read [writing skill-gate rules](../../docs/guides/skill-gate-rules.md) for every key.
