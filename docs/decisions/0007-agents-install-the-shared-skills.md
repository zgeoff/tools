# 0007: Agents install the shared skills

- Date: 2026-11-30
- Decided by: the owner
- Status: decided

## Decision

The owner installs shared skills from [zgeoff/skills](https://github.com/zgeoff/skills) on each
machine. Boxxy installs each job's required skills from the commit pinned in the job's rules.
Maintainers leave shared skills unpinned in the tools repository.

Maintainers commit only skills that belong to their own zgeoff repository. They name those skills
`project-<name>` and use
[the repo-owned skills layout](https://github.com/zgeoff/tools/blob/2855d0d5/docs/decisions/0006-skills-live-in-agents-skills.md).

## Why

In November 2026, when maintainers committed a synced copy of a skill, Boxxy used that copy and
skipped installing the version pinned for the job. The owner installed every shared skill locally
and got a second copy of each from the repository. For each skill change, maintainers had to open a
pull request to update the pin in tools and a sync pull request in every repository.

## Rejected alternatives

| Option                                                                                        | Why not                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Keep syncing copies. Update the pin each time checks pass on `main` in the skills repository. | Boxxy would use synced copies even when a job had a different version pinned. Maintainers would still need a pull request in every repository for each skill change. |
