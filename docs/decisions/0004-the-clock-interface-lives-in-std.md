# 0004: The clock interface lives in std

- Date: 2026-11-21
- Decided by: the owner
- Status: decided

## Decision

In production code across zgeoff repos, accept a clock as input. Use `Clock` from `@zgeoff/std` or
`Pick` to require only the methods you need.

Use `systemClock` from `@zgeoff/std` to read time in milliseconds since the Unix epoch. Cancel
scheduled work with the function that `schedule` returns.

Sleep resolves when the delay ends or the caller aborts. It
never rejects.

Use `createFakeClock` from `@zgeoff/testing/clock` in tests.

Keep `@zgeoff/std` free of dependencies on `@zgeoff/testing`.

## Why

- We keep test packages out of production dependencies by defining the clock interface in the shared
  standard library. On 2026-11-21, every zgeoff repo had the standard library installed. The library
  had no runtime dependencies.
- On 2026-11-21, the repos had four incompatible clock interfaces. With one interface, test authors
  can share one fake across repos.
- When callers abort sleep, it resolves, so they can check for the abort and return without catching
  an error.
- On 2026-11-21, the testing package depended on the standard library for the clock interface. A
  dependency in the other direction would create a cycle and block releases.

## Rejected alternatives

| Option                                             | Why not                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Make one fake support each repo's clock interface. | We would have to implement every method name and make sleep resolve or reject on abort, depending on the interface. |
| Reject when the caller aborts sleep.               | Callers would have to catch an error to handle an abort they requested.                                             |
