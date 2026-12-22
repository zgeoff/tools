import { expect, test } from 'bun:test';
import { createLintTree } from './create-lint-tree.ts';
import { runESLintVerify } from './run-eslint-verify.ts';

test('it returns the messages of each target under its name, in the order given', async () => {
  const rules = { 'zgeoff/no-class': 'error' };

  const directory = await createLintTree(
    { 'mug.ts': 'export class Mug {}\n', 'pan.ts': 'export const pan = 1;\n' },
    rules,
  );

  const result = await runESLintVerify(directory, ['pan.ts', 'mug.ts'], rules);

  expect(result).toStrictEqual([
    { target: 'pan.ts', messages: [] },
    {
      target: 'mug.ts',
      messages: [expect.objectContaining({ ruleId: 'zgeoff/no-class', line: 1, severity: 2 })],
    },
  ]);
});

test.each(['zgeoff/feature-folders', 'zgeoff/file-named-for-export'])(
  'it refuses a second run of %s over one tree, which would drop its once-per-run report',
  async (rule) => {
    const rules = { [rule]: 'error' };

    const directory = await createLintTree({ 'mug.ts': 'export const mug = 1;\n' }, rules);

    await runESLintVerify(directory, ['mug.ts'], rules);

    await expect(runESLintVerify(directory, ['mug.ts'], rules)).rejects.toThrow(
      'lint a fresh tree',
    );
  },
);
