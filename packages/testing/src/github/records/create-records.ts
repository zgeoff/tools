import type { FakeRecords } from '../types.ts';

export interface RecordStore<Seed, Key, Value> {
  readonly label: string;
  readonly readAll: () => readonly Value[];
  readonly read: (key: Key) => Value | undefined;
  readonly add: (input: Seed) => Value;
  readonly change: (current: Value, changes: Partial<Seed>) => Value;
}

export function createRecords<Seed, Key, Value extends object>(
  store: RecordStore<Seed, Key, Value>,
): FakeRecords<Seed, Key, Value> {
  return {
    seed: store.add,
    read: store.read,
    list: (filter = {}) =>
      store
        .readAll()
        .filter((value) =>
          Object.entries(filter).every(([field, wanted]) =>
            Bun.deepEquals(Reflect.get(value, field), wanted),
          ),
        ),
    update: (key, changes) => {
      const current = store.read(key);

      if (current === undefined) {
        throw new Error(`no ${store.label} has the key ${JSON.stringify(key)}`);
      }

      return store.change(current, changes);
    },
  };
}
