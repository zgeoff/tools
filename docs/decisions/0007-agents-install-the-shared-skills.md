# 0007: Agents install the shared skills

- Date: 2026-11-30
- Decided by: the owner
- Status: decided

## Decision

The owner installs shared skills from [zgeoff/skills](https://github.com/zgeoff/skills) on
each machine. Boxxy installs the skills each job needs from the commit that the job's rules pin.
Maintainers leave shared skills unpinned in the tools repository.

Maintainers commit only skills that belong to their own zgeoff repository. They name those skills
`project-<name>` and follow the layout in decision 0006. They keep scripts from shared skills out
of repository checks.

## Why

In November 2026, Boxxy used the copies synced from the commit that tools pinned, even when a job
pinned a different version. The owner installed every shared skill locally and got a
second, often older, copy from the repository. For each skill change, maintainers had to open a
pull request to update the pin in tools and a sync pull request in every repository.

## Rejected alternatives

| Option | Why not |
| ------ | ------- |
| Keep syncing copies. Update the pin each time checks pass on `main` in the skills repository. | Boxxy would still use the synced copies when a job pinned a different version. Maintainers would still need a pull request in every repository for each skill change. |
