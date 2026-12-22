import type { FakeState } from './types.ts';

// Returns the given number, or the next one of the counter. A counted number never repeats a given
// one that is higher.
export function createID(state: FakeState, counter: string, given?: number): number {
  const last = state.counters.get(counter) ?? 0;
  const id = given ?? last + 1;

  state.counters.set(counter, Math.max(last, id));

  return id;
}
