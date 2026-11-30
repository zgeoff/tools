import { expect, test } from 'bun:test';
import { runLintExtendingShared } from './run-lint-extending-shared.ts';

test('it lints the target with the shared config and the repo rules', async () => {
  const result = await runLintExtendingShared(
    { 'src/label.ts': "export const label = 'kettle lid';\n" },
    'src/label.ts',
    { 'zgeoff/no-restricted-words': ['error', { words: ['kettle'] }] },
  );

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-restricted-words)'),
  });
});

test('it passes a clean target', async () => {
  const result = await runLintExtendingShared(
    { 'src/label.ts': "export const label = 'lid';\n" },
    'src/label.ts',
    {},
  );

  expect(result).toStrictEqual({ exitCode: 0, stdout: '' });
});
