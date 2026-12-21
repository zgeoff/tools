import { expect, test } from 'bun:test';
import { runLint } from './src/test-utils/run-lint.ts';
import { runOxlintSource } from './src/test-utils/run-oxlint-source.ts';

test('it flags a multi-line JSDoc block', async () => {
  const source = '/**\n * Documents the export.\n */\nexport const answer = 42;\n';

  const result = await runOxlintSource(source, { 'zgeoff/no-jsdoc': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('no-jsdoc');
});

test('it flags a single-line JSDoc block', async () => {
  const result = await runLint('/** Documents the export. */\nexport const answer = 42;\n', {
    'zgeoff/no-jsdoc': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('no-jsdoc');
});

test('it flags a JSDoc block inside a class body', async () => {
  const source = 'class Box {\n  /**\n   * Holds the value.\n   */\n  value = 1;\n}\n';

  const result = await runLint(source, { 'zgeoff/no-jsdoc': 'error' });

  expect(result.exitCode).toBe(1);
});

test('it leaves line comments and plain block comments alone', async () => {
  const source = [
    '// line comment',
    'export const b = 2;',
    '',
    '/* plain block */',
    'export const c = 3;',
    '',
    '/*',
    ' * plain multi-line block',
    ' */',
    'export const d = 4;',
    '',
  ].join('\n');

  const result = await runLint(source, { 'zgeoff/no-jsdoc': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it exempts inline @type and @lends casts', async () => {
  const source = 'export const config = /** @type {const} */ ({ port: 3000 });\n';

  const result = await runLint(source, { 'zgeoff/no-jsdoc': 'error' });

  expect(result.exitCode).toBe(0);
});
