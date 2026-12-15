# 0007: Agents install the shared skills

- Date: 2026-11-30
- Decided by: the owner
- Status: decided

## Decision

The owner installs shared skills from [zgeoff/skills](https://github.com/zgeoff/skills) on each
machine. Boxxy installs each job's required skills from the commit pinned in the job's rules.
Maintainers leave shared skills unpinned in the tools repository.

Maintainers commit only their repo's own skills as `project-<name>` under `.agents/skills/`. They
symlink `.claude/skills` to `../.agents/skills`.

## Why

- Boxxy used a skill's committed copy over the version pinned for the job, so a job could run a
  skill other than the one its rules named (2026-11).
- The owner installs every shared skill on each machine, so a committed copy added a second one
  (2026-11).
- Each skill change took a pin update in tools and a sync pull request in every repository
  (2026-11).

## Rejected alternatives

| Option                                                                                        | Why not                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Keep syncing copies. Update the pin each time checks pass on `main` in the skills repository. | Boxxy would still use the synced copies for jobs with a different version pinned. Maintainers would still need a pull request in every repository for each skill change. |
