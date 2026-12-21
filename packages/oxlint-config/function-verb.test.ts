import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runLint } from './src/test-utils/run-lint.ts';
import { runOxlintSource } from './src/test-utils/run-oxlint-source.ts';

test('it accepts a free verb outside the role table', async () => {
  const source = 'export function grabConfig(): number {\n  return 1;\n}\n';

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it points a banned verb at its replacement', async () => {
  const source = 'export function fetchUser(): number {\n  return 1;\n}\n';

  const result = await runOxlintSource(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude("banned verb 'fetch'");
  expect(result.stdout).toInclude('`read`');
});

test('it tells a vague banned verb to name what the function does', async () => {
  const source = 'export function processInput(): number {\n  return 1;\n}\n';

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('name what the function does');
});

test('it accepts role-table verbs on declarations, const functions, and class methods', async () => {
  const source = [
    'export function buildThing(): number {',
    '  return 1;',
    '}',
    '',
    'export function withScope(run: () => void): void {',
    '  const applyAll = () => run();',
    '',
    '  applyAll();',
    '}',
    '',
    'export class Box {',
    '  updateValue(): void {}',
    '}',
    '',
  ].join('\n');

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test.each(['to', 'with', 'make', 'use', 'on'])(
  'it rejects the bare template prefix %s',
  async (prefix) => {
    const source = `export const api = {\n  ${prefix}(): void {},\n};\n`;

    const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toInclude(`'${prefix}' is a bare prefix`);
  },
);

test('it accepts each template prefix with a suffix', async () => {
  const source = [
    'export const toPosixPath = (): void => {};',
    'export const withScope = (): void => {};',
    'export const makeExcluder = (): void => {};',
    'export const useDebounce = (): void => {};',
    'export const onRowClick = (): void => {};',
    'export const handleRowClick = (): void => {};',
    '',
  ].join('\n');

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it reports a bare handle as a vague banned verb', async () => {
  const result = await runLint('export const handle = (): void => {};\n', {
    'zgeoff/function-verb': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude("'handle' starts with the banned verb 'handle'");
});

test('it matches a banned verb only at a camelCase boundary', async () => {
  const source = 'export function processionLength(): number {\n  return 1;\n}\n';

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it accepts a digit as the boundary after a verb', async () => {
  const source = [
    'export function run2FA(): void {}',
    '',
    'export function get2FAVerificationURI(): string {',
    "  return '';",
    '}',
    '',
  ].join('\n');

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it flags a banned verb at a digit boundary', async () => {
  const source = 'export function save2FABackupCodes(): void {}\n';

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude("banned verb 'save'");
});

test('it flags a banned verb on object-literal methods and arrow properties', async () => {
  const source = [
    'export const store = {',
    '  fetchUser(): number {',
    '    return 1;',
    '  },',
    '  saveUser: (): void => {},',
    '};',
    '',
  ].join('\n');

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude("'fetchUser' starts with the banned verb 'fetch'");
  expect(result.stdout).toInclude("'saveUser' starts with the banned verb 'save'");
});

test('it skips PascalCase names, getters, setters, and quoted keys', async () => {
  const source = [
    'export function Component(): null {',
    '  return null;',
    '}',
    '',
    'export const visitor = {',
    "  'fetch:exit'(): void {},",
    '};',
    '',
    'export class Box {',
    '  get process(): number {',
    '    return 1;',
    '  }',
    '',
    '  get value(): number {',
    '    return 1;',
    '  }',
    '',
    '  set value(next: number) {}',
    '}',
    '',
  ].join('\n');

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it names the exemptNames option in a banned-verb report', async () => {
  const source = 'export function fetchUser(): number {\n  return 1;\n}\n';

  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.stdout).toInclude('`exemptNames` option of zgeoff/function-verb');
});

test.each([
  ['a method', 'export const server = { fetch(): number {\n    return 1;\n  } };\n'],
  ['an arrow property', 'export const server = { fetch: (): number => 1 };\n'],
])('it passes an object-literal %s named fetch', async (_, source) => {
  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test.each([
  ['a top-level function', 'export function fetch(): number {\n  return 1;\n}\n'],
  ['a variable', 'export const fetch = (): number => 1;\n'],
  [
    'an object property that starts with fetch',
    'export const server = { fetchUser: (): number => 1 };\n',
  ],
])('it reports %s named for fetch', async (_, source) => {
  const result = await runLint(source, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(1);
});

test('it skips names listed in the exemptNames option', async () => {
  const source = 'export function executeQuery(): void {}\n';

  const result = await runLint(source, {
    'zgeoff/function-verb': ['error', { exemptNames: ['executeQuery'] }],
  });

  expect(result.exitCode).toBe(0);
});

test.each([
  ['a module', 'src/fill-kettle.ts'],
  ['a test file', 'src/fill-kettle.test.ts'],
  ['a folder whose name only holds test-utils', 'src/kettle-test-utils/fill-kettle.ts'],
])('it reports a seed in %s outside test-utils', async (_, path) => {
  const source = 'export function seedKettle(): void {}\n';

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(1);

  expect(result.stdout).toInclude(
    "'seedKettle' starts with 'seed', which only test code in a `test-utils` folder or a test kit",
  );
});

test.each([
  ['a seed', 'src/test-utils/seed-kettle.ts', 'export function seedKettle(): void {}\n'],
  ['a bare seed', 'test-utils/seed.ts', 'export const seed = (): void => {};\n'],
  [
    'a word that only starts with seed',
    'src/plant.ts',
    'export function seedlingCount(): number {\n  return 1;\n}\n',
  ],
])('it accepts %s', async (_, path, source) => {
  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/function-verb': 'error' });

  expect(result.exitCode).toBe(0);
});

test.each([
  ['a scoped test kit', '@kettle/testing'],
  ['an unscoped test kit', 'testing'],
])('it accepts a seed in %s package', async (_, name) => {
  const result = await runLintTree(
    {
      'packages/testing/package.json': JSON.stringify({ name }),
      'packages/testing/src/start-kettle.ts': 'export function seedKettle(): void {}\n',
    },
    'packages/testing/src/start-kettle.ts',
    { 'zgeoff/function-verb': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test.each([
  ['a package whose name only ends in testing', '@kettle/load-testing'],
  ['a package with another name in a folder named testing', '@kettle/brew'],
  ['a package whose unscoped name only looks scoped', 'kettle/testing'],
  ['a package with a scope npm refuses', '@tea room/testing'],
])('it reports a seed in %s', async (_, name) => {
  const result = await runLintTree(
    {
      'packages/testing/package.json': JSON.stringify({ name }),
      'packages/testing/src/start-kettle.ts': 'export function seedKettle(): void {}\n',
    },
    'packages/testing/src/start-kettle.ts',
    { 'zgeoff/function-verb': 'error' },
  );

  expect(result.stdout).toInclude("'seedKettle' starts with 'seed'");
});

test('it reports a seed under a nearest package.json that does not parse inside a test kit', async () => {
  const result = await runLintTree(
    {
      'packages/testing/package.json': JSON.stringify({ name: '@kettle/testing' }),
      'packages/testing/fixtures/brew/package.json': '{',
      'packages/testing/fixtures/brew/src/start-kettle.ts':
        'export function seedKettle(): void {}\n',
    },
    'packages/testing/fixtures/brew/src/start-kettle.ts',
    { 'zgeoff/function-verb': 'error' },
  );

  expect(result.stdout).toInclude("'seedKettle' starts with 'seed'");
});

test("it stops the test kit lookup at the root of the file's checkout", async () => {
  const result = await runLintTree(
    {
      'packages/testing/package.json': JSON.stringify({ name: '@kettle/testing' }),
      'packages/testing/vendor/brew/.git/HEAD': '',
      'packages/testing/vendor/brew/src/start-kettle.ts': 'export function seedKettle(): void {}\n',
    },
    'packages/testing/vendor/brew/src/start-kettle.ts',
    { 'zgeoff/function-verb': 'error' },
  );

  expect(result.stdout).toInclude("'seedKettle' starts with 'seed'");
});

test('it reads the test kit from the nearest package.json', async () => {
  const result = await runLintTree(
    {
      'packages/testing/package.json': JSON.stringify({ name: '@kettle/testing' }),
      'packages/testing/fixtures/brew/package.json': JSON.stringify({ name: '@kettle/brew' }),
      'packages/testing/fixtures/brew/src/start-kettle.ts':
        'export function seedKettle(): void {}\n',
    },
    'packages/testing/fixtures/brew/src/start-kettle.ts',
    { 'zgeoff/function-verb': 'error' },
  );

  expect(result.stdout).toInclude("'seedKettle' starts with 'seed'");
});

test('it reads test-utils below the repo root only', async () => {
  const result = await runLintTree(
    {
      'test-utils/.git/HEAD': '',
      'test-utils/src/fill-kettle.ts': 'export function seedKettle(): void {}\n',
    },
    'test-utils/src/fill-kettle.ts',
    { 'zgeoff/function-verb': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude("'seedKettle' starts with 'seed'");
});
