export function toSettledResult<T>(
  promise: PromiseLike<T>,
): Promise<PromiseSettledResult<Awaited<T>>> {
  return settle(promise);
}

// `Promise.allSettled` rejects its own promise when the input's `then` throws, so the helper
// awaits inside a `try` instead. A function named `to…` cannot be `async`.
async function settle<T>(promise: PromiseLike<T>): Promise<PromiseSettledResult<Awaited<T>>> {
  try {
    return { status: 'fulfilled', value: await promise };
  } catch (error) {
    return { status: 'rejected', reason: error };
  }
}
