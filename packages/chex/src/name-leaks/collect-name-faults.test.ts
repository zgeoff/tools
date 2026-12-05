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
    "packages/kettle/src/boil.ts names teapot, which nameLeaks in chex.config.ts bans in the folders it reads. Move the code to where teapot belongs; list the path under teapot in owned when the code is teapot's own; or, when the word means something else here, add an exception with the reason.",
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

  expect(faults).toStrictEqual([
    "packages/kettle/src/boil.ts names teapot, which nameLeaks in chex.config.ts bans in the folders it reads. Move the code to where teapot belongs; list the path under teapot in owned when the code is teapot's own; or, when the word means something else here, add an exception with the reason.",
  ]);
});

test.each<{ title: string; file: string; faults: string[] }>([
  { title: 'inside its own path', file: 'packages/kettle/src/spout/pour.ts', faults: [] },
  {
    title: 'outside its own path',
    file: 'packages/kettle/src/boil.ts',
    faults: [
      "packages/kettle/src/boil.ts names spout, which nameLeaks in chex.config.ts bans in the folders it reads. Move the code to where spout belongs; list the path under spout in owned when the code is spout's own; or, when the word means something else here, add an exception with the reason.",
    ],
  },
])('it finds the faults $faults for a name $title', (row) => {
  const faults = collectNameFaults([{ file: row.file, name: 'spout' }], [], {
    spout: ['packages/kettle/src/spout'],
  });

  expect(faults).toStrictEqual(row.faults);
});

test('it does not let an owned path of one name cover another name', () => {
  const faults = collectNameFaults(
    [{ file: 'packages/kettle/src/spout/pour.ts', name: 'urn' }],
    [],
    { spout: ['packages/kettle/src/spout'] },
  );

  expect(faults).toStrictEqual([
    "packages/kettle/src/spout/pour.ts names urn, which nameLeaks in chex.config.ts bans in the folders it reads. Move the code to where urn belongs; list the path under urn in owned when the code is urn's own; or, when the word means something else here, add an exception with the reason.",
  ]);
});
