# std wait until

`waitUntil`, from `@zgeoff/std`, waits until a value that `read` returns satisfies `isDone`. It
replaces a loop that reads a state, sleeps and reads again. The
[std README](../../packages/std/README.md#waituntil) introduces it.

```ts
import { systemClock, waitUntil } from '@zgeoff/std';

const result = await waitUntil({
  read: () => readJob(jobID),
  isDone: (job) => job.status === 'finished',
  onChange: (wake) => jobEvents.subscribe(jobID, wake),
  clock: systemClock,
  signal: request.signal,
  deadlineMs: systemClock.now() + 30_000,
  wakeAtMs: (job) => job.leaseExpiresAtMs,
});
```

The result is `{ done: true, value }`, or `{ done: false }` when the deadline passes first.
`deadlineMs` and `wakeAtMs` are absolute epoch milliseconds on the clock you pass in.

## What callers rely on

- The wait subscribes with `onChange` before its first read, so a change between the read and the
  wait is never lost. When a change arrives while a read is in flight, the wait discards that read
  and reads again before it decides.
- After a read that is not done, the wait sleeps until the first of a change, the time that
  `wakeAtMs` returns for that value, the deadline or an abort, then reads again. It ignores a
  `wakeAtMs` time that is not in the future, so a value that never changes never makes it poll.
- A read still in flight at the deadline never holds the wait past it. When a change arrived during
  that read, the wait does exactly one more read and resolves from it, even after the deadline. A
  change during that last read earns no further read, so a stream of changes can't keep the wait
  going.
- When the deadline passes while the wait sleeps, it resolves `{ done: false }` without a read,
  unless a change arrived or the `wakeAtMs` time is due. Then it does that one last read.
- A deadline that has already passed still lets a read that settles at once resolve the wait. A read
  that is blocked loses to it straight away.
- On abort the promise rejects with the signal's reason, and a signal that is already aborted
  rejects before any read. When `read` throws, the promise rejects with that error.
- On every exit, the wait removes its subscription and its abort listener, and cancels each pending
  clock sleep through the signal it passes to `clock.sleep`.
- The wait uses only the `now` and `sleep` of the clock you pass in, so a fake clock controls it.
