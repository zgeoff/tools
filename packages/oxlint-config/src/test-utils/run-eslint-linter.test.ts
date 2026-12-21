import { expect, test } from 'bun:test';
import { createLintTree } from './create-lint-tree.ts';
import { runESLintLinter } from './run-eslint-linter.ts';
import { runLintIn } from './run-lint-in.ts';

test('it prints what oxlint prints for the same file and rules, and exits as oxlint does', async () => {
  const rules = { 'zgeoff/function-verb': 'error', 'zgeoff/no-class': 'warn' };

  const directory = await createLintTree(
    {
      'src/kettle.ts':
        '// Pours.\nexport function fetchCup(): number {\n  return 1;\n}\n\nexport class Pot {}\n',
    },
    rules,
  );

  const inProcess = await runESLintLinter(directory, 'src/kettle.ts', rules);
  const oxlint = await runLintIn(directory, directory, 'src/kettle.ts');

  expect(inProcess).toStrictEqual(oxlint);
});

test('it exits 0 and prints nothing for a file the rules accept', async () => {
  const rules = { 'zgeoff/no-class': 'error' };

  const directory = await createLintTree({ 'kettle.ts': 'export const cups = 2;\n' }, rules);
  const result = await runESLintLinter(directory, 'kettle.ts', rules);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
  });
});

test('it exits 0 for a file with only warnings', async () => {
  const rules = { 'zgeoff/no-class': 'warn' };

  const directory = await createLintTree({ 'kettle.ts': 'export class Pot {}\n' }, rules);
  const result = await runESLintLinter(directory, 'kettle.ts', rules);

  expect(result.exitCode).toBe(0);
});

test('it throws for a file that does not parse', async () => {
  const rules = { 'zgeoff/no-class': 'error' };

  const directory = await createLintTree({ 'kettle.ts': 'export const = ;\n' }, rules);

  expect(runESLintLinter(directory, 'kettle.ts', rules)).rejects.toThrow(
    'ESLint could not parse kettle.ts',
  );
});

test('it throws for a rule setting that names no severity', async () => {
  const rules = { 'zgeoff/no-class': ['loud'] };

  const directory = await createLintTree({ 'kettle.ts': 'export const cups = 2;\n' }, rules);

  expect(runESLintLinter(directory, 'kettle.ts', rules)).rejects.toThrow('names no severity');
});
