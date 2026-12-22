import { toPendingPromise } from './to-pending-promise.ts';

// Marks a rejection as handled. The reason is for the reader, and nothing reads it at run time.
export function ignoreRejection(promise: PromiseLike<unknown> | undefined, reason: string): void;

export function ignoreRejection(promise: PromiseLike<unknown> | undefined): void {
  startSettling(promise);
}

// `allSettled` handles the rejection and never rejects. Its promise needs no wait, so the return type
// hides it: the linter accepts no bare promise, whether or not it can reject.
function startSettling(promise: PromiseLike<unknown> | undefined): unknown {
  return Promise.allSettled([waitFor(promise)]);
}

async function waitFor(promise: PromiseLike<unknown> | undefined): Promise<void> {
  await toPendingPromise(promise);
}
