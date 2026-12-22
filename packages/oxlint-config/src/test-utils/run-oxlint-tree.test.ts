import { expect, test } from 'bun:test';
import { runOxlintTree } from './run-oxlint-tree.ts';

test('it reports a problem in the target, and lints no other file of the tree', async () => {
  const result = await runOxlintTree(
    {
      'src/kettle.ts': 'export class Kettle {}\n',
      'src/mug.ts': 'export class Mug {}\n',
    },
    'src/mug.ts',
    { 'zgeoff/no-class': 'error' },
  );

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(/^src\/mug\.ts:1:8: error zgeoff\(no-class\): [^\n]*\n$/u),
  });
});

test('it fails on a disable directive that suppresses nothing', async () => {
  const result = await runOxlintTree(
    {
      'kettle.ts':
        '// oxlint-disable-next-line zgeoff/no-jsdoc -- no block\nexport const cups = 2;\n',
    },
    'kettle.ts',
    { 'zgeoff/no-jsdoc': 'error' },
  );

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('Unused oxlint-disable directive'),
  });
});
