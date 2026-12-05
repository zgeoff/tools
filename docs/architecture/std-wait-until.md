# std wait until

`waitUntil`, from `@zgeoff/std`, waits until a value that `read` returns satisfies `isDone`. Use it
in place of a loop that reads a state, sleeps and reads again. Find it with the other helpers in the
[std README](../../packages/std/README.md#waituntil).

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

Pass `read`, `isDone`, `onChange` and `clock` every time. Leave out `signal` when nothing aborts the
wait, `deadlineMs` when it may wait for ever, and `wakeAtMs` when no value has a time of its own to
end. Return `null` from `wakeAtMs` for a value with no such time. `deadlineMs` and `wakeAtMs` are
absolute epoch milliseconds on the clock you pass in.

The result is `{ done: true, value }` once a read is done, or `{ done: false }` when the deadline
ends the wait first. The rules for the deadline are under [At the deadline](#at-the-deadline).

## What callers rely on

- The wait subscribes with `onChange` before its first read, so a change between the read and the
  wait is never lost. When a change arrives while a read is in flight, the wait discards that read
  and reads again before it decides, because that read may hold the state from before the change.
- After a read that is not done, the wait sleeps until the first of a change, the time that
  `wakeAtMs` returns for that value, the deadline or an abort, then reads again. It ignores a
  `wakeAtMs` time that is not in the future, so a value that never changes never makes it poll.
- On abort the promise rejects with the signal's reason, and a signal that is already aborted
  rejects before any read, so a caller that stops never acts on a late answer. When `read` throws,
  the promise rejects with that error.
- On every exit, the wait removes its subscription and its abort listener, and cancels each pending
  clock sleep through the signal it passes to `clock.sleep`, so a long-lived process that waits many
  times holds nothing from waits that ended.
- The wait uses only the `now` and `sleep` of the clock you pass in, so a fake clock controls it.

## At the deadline

The deadline limits how long the wait sleeps and how long a read can hold it. Once the deadline is
due, the wait picks its result this way:

- A read in flight with no change during it loses to the deadline straight away, and the wait
  resolves `{ done: false }`. A read that has already settled when the deadline falls due still
  counts, so a deadline that passed before the wait began can't hide a value that is ready.
- A change that lands before or at the deadline earns exactly one more read, even past the deadline.
  The wait awaits that read, races it only against an abort, and resolves from it. A change during
  that last read earns no further read, so a stream of changes can't keep the wait going.
- When the deadline passes while the wait sleeps, it resolves `{ done: false }` without a read,
  unless a change arrived or the `wakeAtMs` time is due. Then it does the one last read above.
