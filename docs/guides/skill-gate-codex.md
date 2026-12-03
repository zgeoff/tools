# Gating Codex edits

The start-up stub runs as a Codex hook too. Codex follows Claude Code's hook contract, so the gate
denies an edit, denies a gated tool call, and blocks after a Bash command exactly as it does under
Claude Code. The hook command passes `--harness codex`, which makes the package read the Codex
payload; with no argument the harness is Claude Code. The rules stay in `.claude/skill-gate.json`.

`bunx agent-hooks init` registers the stub in `.codex/hooks.json`. The registered command finds the
repo root with `git`, because Codex sets no `CLAUDE_PROJECT_DIR`. The `PreToolUse` matcher names
Bash, `apply_patch`, which is how Codex edits files, and each gated tool. The stub also runs on
`PostToolUse` for Bash, to check what the command changed, and on `UserPromptSubmit` and
`PostCompact`, to write the gate's ledger.

Codex runs a repo's hooks only in a trusted project, and only after you trust each hook definition.
Open `/hooks` in the Codex CLI and trust the four entries. A changed definition needs a new review.

Codex finds a repo's skills in `.agents/skills`, while the rules and the gate's own skill checks use
`.claude/skills`. Each repo keeps its skills in `.agents/skills` and links `.claude/skills` to it,
as [Skills](../architecture/repo-sync.md#retired-files) describes, so both paths reach the same
files.

## How Codex loads count

Codex has no Skill tool, no Read tool, and no transcript format that hooks may rely on, so the gate
keeps its own ledger of what each session loaded. Three events write it:

- A Bash command that reads `<name>/SKILL.md` under the repo's `.agents/skills` or `.claude/skills`,
  or under `~/.agents/skills`, loads that skill. A Bash command that reads a file that a tool gate
  names as a reference records the reference as read. Only `cat`, `head`, `tail`, `sed -n`, `nl`,
  `less` and `bat` count as reads, and the file has to exist. The path resolves against the
  payload's `cwd`, and a leading unquoted `~/` against `HOME`. A path built from `$HOME` doesn't
  count, because the hook can't see the variable's value.
- A prompt that names a skill present under any of those folders as `$<name>` loads it. Codex puts
  that skill's text into the context with no tool call, so the prompt hook is the only place the
  gate sees it.
- `PostCompact` clears the ledger's skills and reads, as a `compact_boundary` entry does in a Claude
  Code transcript. A skill loaded before a compaction counts only after it loads again. In a check
  with Codex CLI 0.162.0, the model quoted the last sentence of a `$<name>` skill after an automatic
  compaction, so that text may survive in the context or in the compaction summary. The gate clears
  the skill anyway, because a hook cannot tell a kept skill from a summarized one.

The ledger is a JSON file named for the session id, in the gate's `skill-gate` folder beside the
session's rollout file, where the Bash snapshots also live. A session with no rollout file keeps it
under the system temp folder. A subagent reports its parent's session id, so a subagent shares the
parent's ledger.

## Edits and Bash

`apply_patch` carries a patch whose `*** Add File:`, `*** Update File:`, `*** Delete File:` and
`*** Move to:` lines name each path. The gate resolves every path against `cwd` and gates each one
as it gates an `Edit`. It denies the patch when any path is gated and lacks skills, and its denial
names the missing skills per path.

Bash change detection uses the same snapshots as under Claude Code. Codex fires no failure event, so
a command that never reaches `PostToolUse` leaves a snapshot behind. Each snapshot is keyed by its
own `tool_use_id`, so the leftover never affects the next command.
