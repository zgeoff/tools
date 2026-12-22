import { expect, test } from 'bun:test';
import { buildRigConfigSource } from './build-rig-config-source.ts';
import { buildTimeoutSource } from './build-timeout-source.ts';
import { createLintTree } from './create-lint-tree.ts';
import type { FileTree, RuleSettings } from './create-lint-tree.ts';
import { runESLintLinter } from './run-eslint-linter.ts';
import type { RigLanes } from './run-eslint-linter.ts';
import { runLintIn } from './run-lint-in.ts';

function setupTest() {
  return {
    lintInProcess: async (
      files: FileTree,
      target: string,
      rules: RuleSettings,
      rigLanes: RigLanes = null,
    ) => {
      const directory = await createLintTree(files, rules);

      return runESLintLinter(directory, target, rules, rigLanes);
    },
    lintWithOxlint: async (files: FileTree, target: string, rules: RuleSettings) => {
      const directory = await createLintTree(files, rules);

      return runLintIn(directory, directory, target);
    },
  };
}

test('it prints what oxlint prints for errors and warnings in a TypeScript file, and exits as oxlint does', async () => {
  const ctx = setupTest();
  const rules = { 'zgeoff/function-verb': 'error', 'zgeoff/no-class': 'warn' };

  const files = {
    'src/kettle.ts':
      '// Pours.\nexport function fetchCup(): number {\n  return 1;\n}\n\nexport class Pot {}\n',
  };

  const inProcess = await ctx.lintInProcess(files, 'src/kettle.ts', rules);
  const oxlint = await ctx.lintWithOxlint(files, 'src/kettle.ts', rules);

  expect(inProcess).toStrictEqual(oxlint);
});

test('it prints what oxlint prints for a JavaScript file with parameters', async () => {
  const ctx = setupTest();
  const rules = { 'zgeoff/no-restricted-words': ['error', { words: ['kettle'] }] };
  const files = { 'brew.js': "export function brew(cups) {\n  return 'kettle' + cups;\n}\n" };

  const inProcess = await ctx.lintInProcess(files, 'brew.js', rules);
  const oxlint = await ctx.lintWithOxlint(files, 'brew.js', rules);

  expect(inProcess).toStrictEqual(oxlint);
});

test('it prints what oxlint prints, and exits 0, for a file with only warnings', async () => {
  const ctx = setupTest();
  const rules = { 'zgeoff/no-class': 'warn' };
  const files = { 'kettle.ts': 'export class Pot {}\n' };

  const inProcess = await ctx.lintInProcess(files, 'kettle.ts', rules);
  const oxlint = await ctx.lintWithOxlint(files, 'kettle.ts', rules);

  expect({ inProcess, exitCode: inProcess.exitCode }).toStrictEqual({
    inProcess: oxlint,
    exitCode: 0,
  });
});

test('it prints what oxlint prints for a lane rule given the lanes that rig.config.ts declares', async () => {
  const ctx = setupTest();
  const rules = { 'zgeoff/max-test-timeout': 'error' };
  const source = buildTimeoutSource(20_000);
  const config = buildRigConfigSource("{ lanes: { kiln: { limit: '15s' } } }");

  const inProcess = await ctx.lintInProcess(
    { 'oven.kiln.test.ts': source },
    'oven.kiln.test.ts',
    rules,
    new Map([['kiln', 15_000]]),
  );

  const oxlint = await ctx.lintWithOxlint(
    { 'rig.config.ts': config, 'oven.kiln.test.ts': source },
    'oven.kiln.test.ts',
    rules,
  );

  expect(inProcess).toStrictEqual(oxlint);
});

test('it reads no lanes from the rig.config.ts of the repo that runs the test', async () => {
  const ctx = setupTest();

  const result = await ctx.lintInProcess(
    { 'oven.test.ts': buildTimeoutSource(1000), 'oven.ts': '' },
    'oven.test.ts',
    { 'zgeoff/max-test-timeout': ['error', { lanes: ['kiln'] }] },
  );

  expect(result).toStrictEqual({ exitCode: 0, stdout: '' });
});

test('it throws for a file outside the directory, which ESLint does not lint', async () => {
  const ctx = setupTest();

  await expect(
    ctx.lintInProcess({ '../outside.ts': '' }, '../outside.ts', { 'zgeoff/no-class': 'error' }),
  ).rejects.toThrow('ESLint could not lint ../outside.ts');
});

test('it exits 0 and prints nothing for a file the rules accept', async () => {
  const ctx = setupTest();

  const result = await ctx.lintInProcess({ 'kettle.ts': 'export const cups = 2;\n' }, 'kettle.ts', {
    'zgeoff/no-class': 'error',
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: '' });
});

test('it throws for a file that does not parse', async () => {
  const ctx = setupTest();

  await expect(
    ctx.lintInProcess({ 'kettle.ts': 'export const = ;\n' }, 'kettle.ts', {
      'zgeoff/no-class': 'error',
    }),
  ).rejects.toThrow('ESLint could not lint kettle.ts');
});

test('it throws for a rule setting that names no severity', async () => {
  const ctx = setupTest();

  await expect(
    ctx.lintInProcess({ 'kettle.ts': 'export const cups = 2;\n' }, 'kettle.ts', {
      'zgeoff/no-class': ['loud'],
    }),
  ).rejects.toThrow('names no severity');
});
