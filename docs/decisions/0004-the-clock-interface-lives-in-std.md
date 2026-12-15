# 0004: The clock interface lives in std

- Date: 2026-11-21
- Decided by: the owner
- Status: decided

## Decision

In production code across zgeoff repos, accept a clock as input. Use `Clock` from `@zgeoff/std` or
`Pick` to require only the methods you need.

Use the standard library's [system clock](../../packages/std/README.md#usage) to read time in
milliseconds since the Unix epoch and to schedule work the caller can cancel. Sleep resolves when
the delay ends or the caller aborts. It never rejects.

Use the single [fake clock](../../packages/testing/README.md#usage) from `@zgeoff/testing` in tests.

Keep `@zgeoff/std` free of dependencies on `@zgeoff/testing`.

## Why

- We keep test packages out of production dependencies by defining the clock interface in the shared
  standard library. On 2026-11-21, every zgeoff repo had the standard library installed. The library
  had no runtime dependencies.
- On 2026-11-21, the repos had four incompatible clock interfaces. With one interface, test authors
  can share one fake across repos.
- Callers who abort sleep can check for the abort and return without catching an error because
  sleep resolves on abort.
- On 2026-11-21, the testing package depended on the standard library for the clock interface. If
  we also made the standard library depend on the testing package, we would create a cycle that
  blocks releases.

## Rejected alternatives

| Option                                             | Why not                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Make one fake support each repo's clock interface. | We would have to support every method name and make sleep resolve or reject on abort as each interface requires. |
| Reject when the caller aborts sleep.               | Callers would have to catch an error to handle an abort they requested.                                          |
