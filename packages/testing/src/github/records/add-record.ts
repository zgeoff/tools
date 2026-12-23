// Throws when the key is taken.
export function addRecord<Key, Value>(
  map: Map<Key, Value>,
  key: Key,
  value: Value,
  label: string,
): Value {
  if (map.has(key)) {
    throw new Error(`the ${label} ${JSON.stringify(key)} exists already; change it with update()`);
  }

  map.set(key, value);

  return value;
}
