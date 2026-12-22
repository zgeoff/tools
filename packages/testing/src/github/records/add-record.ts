// Throws when the key is taken.
export function addRecord<Key, Value>(
  map: Map<Key, Value>,
  key: Key,
  value: Value,
  label: string,
): Value {
  if (map.has(key)) {
    throw new Error(`a ${label} with the key ${JSON.stringify(key)} exists already`);
  }

  map.set(key, value);

  return value;
}
