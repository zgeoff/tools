import { expect, test } from 'bun:test';
import { defineRig } from '../config/define-rig.ts';
import { collectLaneTestFiles } from './collect-lane-test-files.ts';

test('it gives each lane its own test files and leaves out the ignored ones', () => {
  const config = defineRig({ ignore: ['docs/drafts/**'] });

  const trackedFiles = [
    'src/oven.ts',
    'src/oven.test.ts',
    'src/oven.docker.test.ts',
    'e2e/bake.test.ts',
    'e2e/bake.docker.test.ts',
    'docs/drafts/glaze.test.ts',
    'docs/drafts/glaze.docker.test.ts',
  ];

  const collect = (name: string, suffix: string | null) =>
    collectLaneTestFiles({
      config,
      lane: { name, suffix },
      isWorkspaceRepo: false,
      trackedFiles,
    });

  expect(collect('unit', null)).toStrictEqual(['src/oven.test.ts']);
  expect(collect('e2e', null)).toStrictEqual(['e2e/bake.test.ts']);

  expect(collect('docker', '.docker')).toStrictEqual([
    'src/oven.docker.test.ts',
    'e2e/bake.docker.test.ts',
  ]);
});
