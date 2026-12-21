// The built-in PromiseRejectedResult types its reason as any; the helper narrows it to unknown
export function toSettledResult<T>(
  promise: PromiseLike<T>,
): Promise<
  PromiseFulfilledResult<Awaited<T>> | { readonly status: 'rejected'; readonly reason: unknown }
> {
  return Promise.allSettled([promise]).then(([result]) => result);
}
