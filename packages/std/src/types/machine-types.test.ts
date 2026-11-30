import { expect, expectTypeOf, onTestFinished, test } from 'bun:test';
import { assign, createActor, createMachine, fromPromise, setup, waitFor } from 'xstate';
import type {
  EventObject,
  MachineContext,
  MachineTypes,
  MetaObject,
  ParameterizedObject,
  PromiseActorLogic,
  ProvidedActor,
  SetupTypes,
} from 'xstate';
import { machineTypes } from './machine-types.ts';
import type { MachineTypeBound, MachineTypeKey } from './machine-types.ts';

type XStateTypeKey =
  | keyof SetupTypes<
      MachineContext,
      EventObject,
      Record<string, string>,
      string,
      unknown,
      unknown,
      EventObject,
      MetaObject
    >
  | keyof MachineTypes<
      MachineContext,
      EventObject,
      ProvidedActor,
      ParameterizedObject,
      ParameterizedObject,
      string,
      string,
      unknown,
      unknown,
      EventObject,
      MetaObject
    >;

interface Bell {
  readonly rings: number;
}

type BellEvent = { readonly type: 'ring' } | { readonly type: 'silence' };

test('it allows exactly the keys xstate reads from types', () => {
  const hasNoneMissing: [Exclude<XStateTypeKey, MachineTypeKey>] extends [never] ? true : false =
    true;

  const hasNoneExtra: [Exclude<MachineTypeKey, XStateTypeKey>] extends [never] ? true : false =
    true;

  expect({ hasNoneMissing, hasNoneExtra }).toStrictEqual({
    hasNoneMissing: true,
    hasNoneExtra: true,
  });
});

test('it bounds its type argument by the keys xstate reads', () => {
  expectTypeOf(machineTypes).toEqualTypeOf<<T extends MachineTypeBound<T>>() => T>();

  expect(machineTypes<{ events: BellEvent }>()).toBeEmpty();
});

test('it refuses a key xstate does not read', () => {
  interface Spec {
    readonly events: BellEvent;
    readonly rings: true;
  }

  expectTypeOf<Spec>().not.toExtend<MachineTypeBound<Spec>>();
});

test('it refuses a union with a member that holds a key xstate does not read', () => {
  type Spec = { readonly events: BellEvent } | { readonly events: BellEvent; readonly rings: true };

  expectTypeOf<Spec>().not.toExtend<MachineTypeBound<Spec>>();
});

test('it accepts a union whose every member holds only keys xstate reads', () => {
  type Spec = { readonly events: BellEvent } | { readonly context: Bell };

  expectTypeOf<Spec>().toExtend<MachineTypeBound<Spec>>();
});

test('it types a machine with events only', () => {
  const machine = setup({ types: machineTypes<{ events: BellEvent }>() }).createMachine({
    initial: 'quiet',
    states: { quiet: { on: { ring: 'ringing' } }, ringing: { on: { silence: 'quiet' } } },
  });

  const actor = createActor(machine).start();

  onTestFinished(() => {
    actor.stop();
  });

  expectTypeOf<{ type: 'knock' }>().not.toExtend<Parameters<typeof actor.send>[0]>();

  actor.send({ type: 'ring' });

  const context: MachineContext = actor.getSnapshot().context;

  expect({ value: actor.getSnapshot().value, context }).toStrictEqual({
    value: 'ringing',
    context: {},
  });
});

test('it types a machine with context and events', () => {
  const machine = setup({
    types: machineTypes<{ context: Bell; events: BellEvent }>(),
  }).createMachine({
    context: { rings: 0 },
    on: { ring: { actions: assign({ rings: (args) => args.context.rings + 1 }) } },
  });

  const actor = createActor(machine).start();

  onTestFinished(() => {
    actor.stop();
  });

  actor.send({ type: 'ring' });

  const rings: number = actor.getSnapshot().context.rings;

  expectTypeOf(actor.getSnapshot().context).not.toHaveProperty('volume');

  expect(rings).toBe(1);
});

test('it types a machine with context, events and input', () => {
  const machine = setup({
    types: machineTypes<{ context: Bell; events: BellEvent; input: { readonly start: number } }>(),
  }).createMachine({
    context: (args) => ({ rings: args.input.start }),
    on: { ring: { actions: assign({ rings: (args) => args.context.rings + 1 }) } },
  });

  const actor = createActor(machine, { input: { start: 4 } }).start();

  onTestFinished(() => {
    actor.stop();
  });

  expectTypeOf<{ input: { start: string } }>().not.toExtend<
    NonNullable<Parameters<typeof createActor<typeof machine>>[1]>
  >();

  actor.send({ type: 'ring' });

  expect(actor.getSnapshot().context.rings).toBe(5);
});

test('it types a machine with actors that setup provides', async () => {
  const machine = setup({
    types: machineTypes<{ context: Bell; events: BellEvent }>(),
    actors: { countRings: fromPromise(() => Promise.resolve(3)) },
  }).createMachine({
    context: { rings: 0 },
    initial: 'counting',
    states: {
      counting: {
        invoke: {
          src: 'countRings',
          onDone: {
            target: 'counted',
            actions: assign({ rings: (args) => args.event.output }),
          },
        },
      },
      counted: {},
    },
  });

  const actor = createActor(machine).start();

  onTestFinished(() => {
    actor.stop();
  });

  const snapshot = await waitFor(actor, (state) => state.matches('counted'));

  expect(snapshot.context.rings).toBe(3);
});

test('it types a machine with actors declared in its types', async () => {
  const machine = createMachine({
    types: machineTypes<{
      context: Bell;
      events: BellEvent;
      actors: { src: 'countRings'; logic: PromiseActorLogic<number> };
    }>(),
    context: { rings: 0 },
    initial: 'counting',
    states: {
      counting: {
        invoke: {
          src: 'countRings',
          onDone: {
            target: 'counted',

            // createMachine types a declared actor's done output as any
            actions: assign({ rings: (args) => Number(args.event.output) }),
          },
        },
      },
      counted: {},
    },
  }).provide({ actors: { countRings: fromPromise(() => Promise.resolve(3)) } });

  const wordLogic = fromPromise(() => Promise.resolve('three'));

  expectTypeOf<{ actors: { countRings: typeof wordLogic } }>().not.toExtend<
    Parameters<typeof machine.provide>[0]
  >();

  const actor = createActor(machine).start();

  onTestFinished(() => {
    actor.stop();
  });

  const snapshot = await waitFor(actor, (state) => state.matches('counted'));

  expect(snapshot.context.rings).toBe(3);
});
