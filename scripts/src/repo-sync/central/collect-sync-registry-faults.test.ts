import { expect, test } from 'bun:test';
import { buildMockSyncEntry } from '../../test-utils/build-mock-sync-entry.ts';
import { collectSyncRegistryFaults } from './collect-sync-registry-faults.ts';

function setupTest() {
  return {
    manifest: [
      buildMockSyncEntry({ name: 'editorconfig' }),
      buildMockSyncEntry({ name: 'workflow-pr', optIn: true }),
    ],
    manifestKeys: new Map<string, readonly string[]>(),
  };
}

test('it finds no fault in a registry that names opt-in entries to include and entries to skip', () => {
  const ctx = setupTest();

  expect(
    collectSyncRegistryFaults({
      ...ctx,
      registry: new Map([
        ['example/kettle', { central: true, include: ['workflow-pr'], skip: ['editorconfig'] }],
      ]),
    }),
  ).toStrictEqual([]);
});

test('it finds an include that names no manifest entry', () => {
  const ctx = setupTest();

  expect(
    collectSyncRegistryFaults({
      ...ctx,
      registry: new Map([
        ['example/kettle', { central: true, include: ['workflow-tea'], skip: [] }],
      ]),
    }),
  ).toStrictEqual(['example/kettle includes workflow-tea, which no manifest entry has']);
});

test('it finds an include that names an entry which is not opt-in', () => {
  const ctx = setupTest();

  expect(
    collectSyncRegistryFaults({
      ...ctx,
      registry: new Map([
        ['example/kettle', { central: true, include: ['editorconfig'], skip: [] }],
      ]),
    }),
  ).toStrictEqual(['example/kettle includes editorconfig, which is not an opt-in entry']);
});

test.each(['tea-cosy', 'memory-cap'])(
  'it finds a skip of %s, which no manifest entry has',
  (name) => {
    const ctx = setupTest();

    expect(
      collectSyncRegistryFaults({
        ...ctx,
        registry: new Map([['example/kettle', { central: true, include: [], skip: [name] }]]),
      }),
    ).toStrictEqual([`example/kettle skips ${name}, which no manifest entry has`]);
  },
);

test('it finds an entry that a repo lists in both include and skip', () => {
  const ctx = setupTest();

  expect(
    collectSyncRegistryFaults({
      ...ctx,
      registry: new Map([
        ['example/kettle', { central: true, include: ['workflow-pr'], skip: ['workflow-pr'] }],
      ]),
    }),
  ).toStrictEqual(['example/kettle lists workflow-pr in both include and skip']);
});

test.each(['build', 'scripts'])('it finds an entry that uses the removed key %s', (key) => {
  const ctx = setupTest();

  const facts = {
    ...ctx,
    registry: new Map([['example/kettle', { central: true, include: [], skip: [] }]]),
    manifestKeys: new Map([['editorconfig', ['name', 'files', key]]]),
  };

  expect(collectSyncRegistryFaults(facts)).toStrictEqual([
    `the entry editorconfig uses ${key}, which the central sync does not run`,
  ]);
});
