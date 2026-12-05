import { expect, test } from 'bun:test';
import { collectNameFaults } from './collect-name-faults.ts';

test.each([
  { title: 'its folder', where: 'packages/kettle' },
  { title: 'its file', where: 'packages/kettle/src/boil.ts' },
])('it finds no fault for a name that an exception on $title covers', (row) => {
  const faults = collectNameFaults(
    [{ file: 'packages/kettle/src/boil.ts', name: 'teapot' }],
    [{ where: row.where, names: ['teapot'] }],
    {},
  );

  expect(faults).toStrictEqual([]);
});

test('it names the file, the name and the fix for a name that no exception covers', () => {
  const faults = collectNameFaults(
    [{ file: 'packages/kettle/src/boil.ts', name: 'teapot' }],
    [],
    {},
  );

  expect(faults).toStrictEqual([
    "packages/kettle/src/boil.ts names teapot, which the name-leaks config bans in the folders it reads. Move the code to where teapot belongs; list the path under teapot in owned when the code is teapot's own; or, when the word means something else here, add an exception with the reason.",
  ]);
});

test.each([
  { title: 'another folder', where: 'packages/kettles', names: ['teapot'] },
  { title: 'another name', where: 'packages/kettle', names: ['urn'] },
])('it finds a fault when an exception covers $title', (row) => {
  const faults = collectNameFaults(
    [{ file: 'packages/kettle/src/boil.ts', name: 'teapot' }],
    [{ where: row.where, names: row.names }],
    {},
  );

  expect(faults).toHaveLength(1);
});

test.each([
  { title: 'inside its own path', file: 'packages/kettle/src/spout/pour.ts', faults: 0 },
  { title: 'outside its own path', file: 'packages/kettle/src/boil.ts', faults: 1 },
])('it finds $faults faults for a name $title', (row) => {
  const faults = collectNameFaults([{ file: row.file, name: 'spout' }], [], {
    spout: ['packages/kettle/src/spout'],
  });

  expect(faults).toHaveLength(row.faults);
});

test('it does not let an owned path of one name cover another name', () => {
  const faults = collectNameFaults(
    [{ file: 'packages/kettle/src/spout/pour.ts', name: 'urn' }],
    [],
    { spout: ['packages/kettle/src/spout'] },
  );

  expect(faults).toHaveLength(1);
});
