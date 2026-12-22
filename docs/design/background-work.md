# Background work

Code often starts a promise that nothing waits for, such as a log write or a reconnect loop. Today
it writes `void promise`, which hides whether a failure is handled, and a shutdown can't wait for
the work. Where a caller can't await, two helpers in `@zgeoff/std` replace `void` in every repo, and
the shared lint then rejects it.

To call the helpers, see the [std README](../../packages/std/README.md). To load the `zgeoff/*`
rules, see the [oxlint-config README](../../packages/oxlint-config/README.md).

## Shape

```mermaid
flowchart LR
  code[code that starts work] -->|"background.run(label, work)"| owner[background work]
  owner -->|"a failure and its label"| onError
  shutdown -->|"stop(timeoutMs)"| owner
  other[code whose failure is handled elsewhere] -->|"ignoreRejection(promise, reason)"| dropped[nothing happens]
```

## Contracts

```ts
// @zgeoff/std

// One owner per process, module or component, created where its logger is known.
const background = createBackgroundWork({
  onError: (error, label) => logger.error('{label} failed: {error}', { label, error }),
});

background.run('record the last agent', () => store.writeLastUsedAgent(agent));
background.run('renew the leases', (signal) => renewUntilStopped(leases, signal));

await background.stop(5000); // { unfinished: [] }, or { unfinished: ['renew the leases'] }

interface BackgroundWorkOptions {
  // Times the limit of `stop`. The default is `systemClock`.
  readonly clock?: Pick<Clock, 'schedule'>;

  // Gets every failure, a synchronous throw included. It may be async.
  readonly onError: (error: unknown, label: string) => unknown;
}

interface BackgroundWork {
  // Starts the work at once and returns nothing. The label says what the work does, for the log.
  readonly run: (label: string, work: (signal: AbortSignal) => unknown) => void;

  // Aborts the signal, then waits for the work in flight. Never rejects.
  readonly stop: (timeoutMs: number) => Promise<{ readonly unfinished: readonly string[] }>;
}
```

```ts
// @zgeoff/std

ignoreRejection(response.body?.cancel(), 'the caller already has the error that ended the read');

// Marks a rejection as handled. The reason is for the reader, and nothing reads it at run time.
function ignoreRejection(promise: PromiseLike<unknown> | undefined, reason: string): void;
```

When a failure must end the process, give that work an owner of its own:

```ts
const stopping = createBackgroundWork({
  onError: (error, label) => {
    logger.fatal('{label} failed: {error}', { label, error });
    process.exit(1);
  },
});

process.on('SIGTERM', () => {
  stopping.run('stop the daemon', stopDaemon);
});
```

At shutdown, refuse new input, wait for the work, then close what the work uses:

```ts
unsubscribe();

const { unfinished } = await background.stop(5000);

if (unfinished.length > 0) {
  logger.warn('closing the database with work unfinished: {unfinished}', { unfinished });
}

await database.close();
```

```jsonc
// @zgeoff/oxlint-config, once every repo has moved
"zgeoff/no-void": "error",
"typescript/no-floating-promises": [
  "error",
  {
    "ignoreVoid": false,
    // UI library calls that keep their own errors, written bare. Each entry names the package that
    // declares the type, because a bare name also matches another package's function.
    "allowForKnownSafeCalls": [
      {
        "from": "package",
        "package": "@tanstack/router-core",
        "name": ["NavigateFn", "UseNavigateResult", "InvalidateFn"],
      },
      {
        "from": "package",
        "package": "@tanstack/query-core",
        "name": [
          "invalidateQueries",
          "resetQueries",
          "refetchQueries",
          "cancelQueries",
          "prefetchQuery",
          "refetch",
          "fetchNextPage",
          "fetchPreviousPage",
        ],
      },
    ],
  },
],
```

## Constraints

### `run`

- `run` never throws, and no failure of its work becomes an unhandled rejection.
- `run` calls `work` before it returns, so work keeps the order it was started in.
- When `work` returns something other than a promise, it is finished at once.
- A piece of work ends when the work has settled and, if it failed, its `onError` has settled too.
  The owner keeps nothing about it after that.
- When `onError` throws or rejects, the owner writes both errors with `console.error`.
- When `run` is called after `stop`, the work doesn't start, and `onError` gets an error that says
  so. `stop` doesn't wait for that report, and doesn't list the label.

### `stop`

- `stop` resolves as soon as the last piece of work ends, or after `timeoutMs`, and gives the label
  of each piece that hasn't ended. A second `stop` returns the first one's promise.
- Work that rejects because `stop` aborted its signal didn't fail, so a clean shutdown reports
  nothing. The owner checks the error: it is the signal's `reason`, or its `cause` is that reason.
  `fetch` gives the first, and `node:timers/promises` the second. This check applies only once the
  signal has aborted. Before that, the `reason` is `undefined` and would match an error that has no
  `cause`.
- Every other failure during or after `stop` still reaches `onError`. Work that outlives the limit
  can fail because the shutdown closed what it uses, and the shutdown goes on without it.
- Work never stops the owner that runs it, because the work would wait for itself until the limit.

### Lint

- `zgeoff/no-void` reports every `void` expression. On an `expect` chain its message says to `await`
  it. Elsewhere it says to await the promise, or to use `createBackgroundWork` or `ignoreRejection`
  from `@zgeoff/std`, and when to use each.
- `zgeoff/no-void` also reports an `expect` chain passed to `ignoreRejection`, because a failed
  assertion would pass the test.
- The rule goes by the names `expect` and `ignoreRejection`, in any file, so it also covers
  Playwright's `expect` and a repo's own copy of the helper.
- `zgeoff/test-shape` keeps its own check for `void` on a matcher until the last rollout step.

### At a call site

- Await work that can be awaited. A helper is for a caller that can't wait, such as an event
  handler, a timer or a constructor.
- Give the work to an owner by default, also when it can't fail today. Use `ignoreRejection` only
  for a failure that the caller can lose with no effect, or that other code already handles.
- When a person must see the failure, such as in a form or a TUI notice, catch it inside the work
  and show it. The owner catches what that misses.
- Whoever creates an owner stops it: a process in its shutdown, a module in its own `stop` or
  `dispose`, and a component when it unmounts.
- At shutdown, log each unfinished label before you close anything.
- Destructure `refetch`, `fetchNextPage` and `fetchPreviousPage` from a query's result under their
  own names. The linter matches `queryClient.invalidateQueries()`, a method of a class, but not
  `query.refetch()`, a function in an object type, nor a renamed copy. When two queries in one
  component would clash, use `ignoreRejection`.

Both helpers run in a browser, a worker and Bun, and add no dependency to `@zgeoff/std`.

## Rollout

1. `@zgeoff/oxlint-config` lifts the ban on `void` that 0.16.14 brought in, except on a test
   matcher. The ban came before the helpers, so it left background work no allowed form.
2. `@zgeoff/std` releases both helpers, and `@zgeoff/oxlint-config` releases `zgeoff/no-void`,
   turned off.
3. Move each of noslop, boxxy, atc, impz, nixie, vers, cloud, pepys, mindbutter, wringer and osrs in
   one pull request per repo. In it, replace the repo's `void` sites, tests included, delete the
   repo's own copies of these helpers, and turn on the final settings in the repo's own
   `.oxlintrc.json`. CI's type-aware lint then proves the move, and blocks a new `void`.
4. Once all 11 repos have moved, `@zgeoff/oxlint-config` turns the final settings on for everyone,
   and each repo drops its own lines.

nixie-definitions doesn't take the shared config, and its own lint already bans `void`. tools has no
`void` to move.

## Designer's calls and assumptions

- **`void` is banned once every repo has moved.** Agents follow lint messages to the letter, so the
  lint leaves them one path. Allowing `void` for good was turned down, because it hides a promise
  that nobody handles.
- **One owner holds the error handler, and each call gives only a label.** 637 of the 727 product
  sites can't reject today, so an `onError` at each call would be noise. A one-off
  `runInBackground(work, onError)` was turned down, because it would give two ways to start work and
  no way to wait for it.
- **`run` takes a function.** A promise argument misses a synchronous throw, and can't get the
  signal.
- **`stop` requires a time limit.** Without one, a stuck write would hold a shutdown open for ever.
- **`ignoreRejection` requires a reason.** An empty `catch` is the easiest way to hide a bug, so an
  author has to say why the failure doesn't matter.
- **UI library calls stay bare.** About 130 sites call a router or a query client that keeps its own
  errors. A wrapper would catch only the rare rejections listed under Accepted risks, which isn't
  worth the noise at every call.
- **`fetchQuery` and `router.load` stay off the list.** `fetchQuery` rejects when its query fails,
  and `router.load` is unproven.

## Accepted risks

- **An author gives a false reason to `ignoreRejection`.** It reaches whoever debugs the lost
  failure, who finds the reason at the call and can correct it.
- **A listed UI call fails.** A query call rejects when it gets `throwOnError: true`, or when the
  app's own `select` or `getNextPageParam` throws. A navigation rejects when the app's own search
  updater throws, and `router.invalidate` throws when the app's own `filter` does. No repo passes
  `throwOnError`. It reaches the app's developer, who sees the error in the browser console or the
  error tracker, and can fix the callback or await the call.
- **A floating `PromiseLike` that isn't a `Promise` passes the lint.** The lint reports a floating
  `Promise` unless a call on the `allowForKnownSafeCalls` list returns it. It skips any other
  thenable unless `checkThenables` is on, and nobody has tried that option on the repos. It reaches
  whoever debugs the lost work, who can add an `await`.
- **A library rejects an aborted call with an error of its own.** The owner then reports it at a
  clean shutdown. It reaches whoever reads the log, who can catch that error inside the work.
- **A test asserts inside the work it gives to `run`.** The failed assertion goes to `onError`, and
  the test passes. The linter can't tell an owner's `run` from another method of that name. It
  reaches the reviewer, who sees an assertion that nothing awaits.
- **A bare floating promise gets the linter's own message, which also suggests `.catch()`.** It
  reaches the author, whom `promise/prefer-await-to-then` then stops. `await`, which the message
  names first, is the right fix for most sites, and `void` leads to the message that names the
  helpers.
- **A test stores a matcher's promise in a variable and passes that to `ignoreRejection`.** The lint
  sees only a direct `expect` chain. It reaches the reviewer, who sees a reason given for ignoring
  an assertion.

## Builder decides

- File names, internal names and test layout.
- The wording of the error for work started after `stop`.

## Out of scope

- A process-wide handler for unhandled rejections. It would hide the next missed failure.
- Repeating work on a timer. Repos already have helpers for that.
