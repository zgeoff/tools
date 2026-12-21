export function toSettledResult<T>(
  promise: PromiseLike<T>,
): Promise<PromiseSettledResult<Awaited<T>>> {
  return Promise.allSettled([promise]).then(([result]) => result);
}
