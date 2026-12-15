# 0007: Agents install the shared skills

- Date: 2026-11-30
- Decided by: the owner
- Status: decided

## Decision

The owner installs shared skills from [zgeoff/skills](https://github.com/zgeoff/skills) on each
machine. Boxxy installs each job's required skills from the commit pinned in the job's rules.
Maintainers leave shared skills unpinned in the tools repository.

Maintainers commit only skills that belong to their own zgeoff repository. They name those skills
`project-<name>` and use [the repo-owned skills layout](./0006-skills-live-in-agents-skills.md).

## Why

In November 2026, Boxxy skipped installing skills the repo committed, so the synced copy took
precedence over the job's pinned version. The owner installed every shared skill locally and got a
second copy of each from the repository. For each skill change, maintainers had to open a pull
request to update the pin in tools and a sync pull request in every repository.

## Rejected alternatives

| Option                                                                                        | Why not                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Keep syncing copies. Update the pin each time checks pass on `main` in the skills repository. | Boxxy would still use the synced copies for jobs with a different version pinned. Maintainers would still need a pull request in every repository for each skill change. |
