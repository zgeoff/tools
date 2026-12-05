import { expect, test } from 'bun:test';
import { collectStaleOwnedPaths } from './collect-stale-owned-paths.ts';

test('it finds no fault for an owned path that holds its name', () => {
  const faults = collectStaleOwnedPaths(
    [{ file: 'packages/kettle/src/spout/pour.ts', name: 'spout' }],
    { spout: ['packages/kettle/src/spout'] },
    ['packages/kettle'],
  );

  expect(faults).toStrictEqual([]);
});

test.each([
  { title: 'holds no name', leaks: [] },
  {
    title: 'holds only another name',
    leaks: [{ file: 'packages/kettle/src/spout/pour.ts', name: 'urn' }],
  },
])('it finds a fault for an owned path that $title', (row) => {
  const faults = collectStaleOwnedPaths(row.leaks, { spout: ['packages/kettle/src/spout'] }, [
    'packages/kettle',
  ]);

  expect(faults).toStrictEqual([
    'the owned path packages/kettle/src/spout of spout holds no spout name. Delete it.',
  ]);
});

test('it leaves alone an owned path outside the folders it reads', () => {
  const faults = collectStaleOwnedPaths([], { spout: ['packages/kettle/src/spout'] }, [
    'packages/urn',
  ]);

  expect(faults).toStrictEqual([]);
});
