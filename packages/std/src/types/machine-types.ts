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

// xstate reads the value only at compile time, so the implementation returns an empty object.
export function machineTypes<
  T extends MachineTypeSpec & Record<Exclude<keyof T, MachineTypeKey>, never>,
>(): T;

export function machineTypes(): unknown {
  return {};
}
