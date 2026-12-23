// The record with the changes over it. A spread of a union typed as itself loses which member it
// is, so the type comes from the current record.
export function buildChanged<Value extends object>(current: Value, changes: object): Value {
  return { ...current, ...changes };
}
