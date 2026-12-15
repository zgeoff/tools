# 0004: The clock interface lives in std

- Date: 2026-11-21
- Decided by: the owner
- Status: decided

## Decision

In production code across zgeoff repos, take a clock as input. Use `Clock` from `@zgeoff/std` or a
`Pick` of the methods you need.

Use the standard library's system clock to read time in milliseconds since the Unix epoch and to
schedule work the caller can cancel. Sleep resolves when the delay ends or the caller aborts. It
never rejects.

Use the single fake clock from `@zgeoff/testing` in tests.

Keep `@zgeoff/std` free of any dependency on `@zgeoff/testing`.

## Why

- We keep test packages out of production dependencies by defining the clock interface in the shared
  standard library. On 2026-11-21, every zgeoff repo installed it and it had no runtime
  dependencies.
- On 2026-11-21, the repos had four incompatible clock interfaces. One interface lets test authors
  share one fake across repos.
- When callers abort sleep, it resolves, so they can check for the abort and return without catching
  an error.
- On 2026-11-21, the testing package depended on the standard library for the clock interface. A
  dependency in the other direction would create a cycle and block releases.

## Rejected alternatives

| Option                                             | Why not                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Make one fake support each repo's clock interface. | We would have to implement every method name and make sleep resolve or reject on abort, depending on the interface. |
| Reject when the caller aborts sleep.               | Callers would have to catch an error to handle an abort they requested.                                             |
