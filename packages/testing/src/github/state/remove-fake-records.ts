import type { FakeState } from './types.ts';

// Empties the state in place, so every handler and record keeps reading the same maps.
export function removeFakeRecords(state: FakeState): void {
  for (const value of Object.values(state)) {
    if (value instanceof Map) {
      value.clear();
    }
  }

  state.requests.length = 0;
  state.interceptors.length = 0;
  state.resets += 1;
}
