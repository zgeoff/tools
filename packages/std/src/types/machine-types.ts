// The keys xstate reads from `types` in setup() and in createMachine().
export type MachineTypeKey =
  | 'context'
  | 'events'
  | 'children'
  | 'tags'
  | 'input'
  | 'output'
  | 'emitted'
  | 'meta'
  | 'transitionMeta'
  | 'actors'
  | 'actions'
  | 'guards'
  | 'delays';

type MachineTypeSpec = Partial<Readonly<Record<MachineTypeKey, unknown>>>;

// keyof a union holds only the keys its members share, so collect each member's keys.
type MemberKeys<T> = T extends unknown ? keyof T : never;

// A types value whose every member holds only keys xstate reads.
export type MachineTypeBound<T> = MachineTypeSpec &
  Record<Exclude<MemberKeys<T>, MachineTypeKey>, never>;

// xstate reads the value only at compile time, so the result is an empty object that claims T.
export function machineTypes<T extends MachineTypeBound<T>>(): T {
  return {} as T;
}
