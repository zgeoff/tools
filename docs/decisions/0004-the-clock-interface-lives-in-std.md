# 0004: The clock interface lives in std

- Date: 2026-11-21
- Decided by: the owner
- Status: decided

## Decision

Use the shared clock interface (`Clock`) from `@zgeoff/std` for production code across zgeoff repos.
Require only the clock methods your code uses.

Use the standard library's system clock to read time in milliseconds since the Unix epoch and to
schedule work the caller can cancel. Sleep resolves when the delay ends or the caller aborts. It
never rejects.

Use the single fake clock from `@zgeoff/testing` in tests.

Keep `@zgeoff/std` free of any dependency on `@zgeoff/testing`.

For implementation details, see `@zgeoff/std` and `@zgeoff/testing`.

## Why

- We keep test packages out of production dependencies by defining the clock interface in the shared
  standard library. As of November 2026, the standard library has no runtime dependencies.
- Test authors can share one fake across repos that use the same method names, argument order, and
  abort behavior.
- When callers abort sleep, it resolves, so they can check for the abort and return without catching
  an error.
- The testing package depends on the standard library for the clock interface. If we make the
  standard library depend on the testing package, the cycle blocks releases.

## Rejected alternatives

| Option                                             | Why not                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Make one fake support each repo's clock interface. | We would have to implement every method name and make sleep resolve or reject on abort, depending on the interface. |
| Reject when the caller aborts sleep.               | Callers would have to catch an error to handle an abort they requested.                                             |
