export function toPendingPromise(value: unknown): Promise<unknown> | undefined {
  if ((typeof value !== 'object' || value === null) && typeof value !== 'function') {
    return undefined;
  }

  const isPromise = value instanceof Promise;

  // Await observes a promise with the built-in constructor without reading its then property.
  if (isPromise && value.constructor === Promise) {
    return value;
  }

  // Use the built-in method on a subclass too, so its own getter cannot hide its rejection.
  const thenSource = isPromise ? Promise.prototype : value;
  const then: unknown = Reflect.get(thenSource, 'then');

  if (typeof then !== 'function') {
    return undefined;
  }

  const pending = Promise.withResolvers<unknown>();

  // Await calls a thenable in a microtask. Keep that order with the method we already read.
  queueMicrotask(() => {
    try {
      Reflect.apply(then, value, [pending.resolve, pending.reject]);
    } catch (error) {
      pending.reject(error);
    }
  });

  return pending.promise;
}
