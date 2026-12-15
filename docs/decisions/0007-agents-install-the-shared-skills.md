# 0007: Agents install the shared skills

- Date: 2026-11-30
- Status: decided

## Decision

No zgeoff repo keeps a copy of a shared skill from
[zgeoff/skills](https://github.com/zgeoff/skills), and tools pins no commit of it. The owner
installs the shared skills on each machine, and [boxxy](https://github.com/zgeoff/boxxy) installs
the skills each job needs, at the commit that its rules pin. A repo keeps only its own
`project-<name>` skills, in `.agents/skills/`, as [0006](https://github.com/zgeoff/tools/blob/2855d0d5/docs/decisions/0006-skills-live-in-agents-skills.md)
describes.

## Why

- boxxy skips a skill that the repo commits, so a synced copy at the tools pin replaced the skill
  that a job's rules picked.
- On the owner's machine, every shared skill was installed, so a repo's copy added a second, often
  older version of the same skill.
- Each change to a skill took a pin pull request in tools and a sync pull request in every repo.

## Rejected alternatives

- **Keep the copies, and move the pin with each green main of zgeoff/skills.** The copies still beat
  boxxy's pin, and every skill change still fans out to every repo.

## Consequences

- The skill gate reads the user's skills folder for the harness, `~/.claude/skills` under Claude
  Code and `~/.agents/skills` under Codex, beside the repo's own `.claude/skills`.
- A repo's checks never run a script from a shared skill. They run the same check through
  [`chex`](../../packages/chex/README.md).
