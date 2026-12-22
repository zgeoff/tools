# 0008: Fakes of outside services live in `@zgeoff/testing`

- Date: 2026-12-23
- Decided by: the owner
- Status: decided

## Decision

A fake of an outside service lives in `@zgeoff/testing`, one subpath for each service, such as
`@zgeoff/testing/github`. Each zgeoff service publishes its own fake.

## Why

- Each zgeoff repo already installs the testing package, so a repo gets a fake with no new package
  (checked 2026-12).
- Ten repos each kept their own fake of GitHub, and the fakes had drifted apart from each other and
  from GitHub (2026-12).

## Rejected alternatives

| Option                             | Why not                                               |
| ---------------------------------- | ----------------------------------------------------- |
| A package for each outside service | Every repo already installs the testing package.      |
| Each repo keeps its own fake       | Ten fakes of one service had drifted apart (2026-12). |
