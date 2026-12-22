import { expect, test } from 'bun:test';
import { runLint } from './src/test-utils/run-lint.ts';
import { runOxlintSource } from './src/test-utils/run-oxlint-source.ts';

test.each([
  [
    'a function declaration, with unknown',
    'function pour(cup: string): string;\nfunction pour(cup: unknown): unknown {\n  return cup;\n}\n',
    'unknown',
  ],
  [
    'an exported function, with any',
    'export function pour(cup: string): string;\nexport function pour(cup: unknown): any {\n  return cup;\n}\n',
    'any',
  ],
  [
    'a default export',
    'export default function pour(cup: string): string;\nexport default function pour(cup: unknown): unknown {\n  return cup;\n}\n',
    'unknown',
  ],
  [
    'a function in a block',
    'export function brew(): void {\n  function pour(cup: string): string;\n  function pour(cup: unknown): unknown {\n    return cup;\n  }\n}\n',
    'unknown',
  ],
  [
    'a class method',
    'export class PourError extends Error {\n  pour(cup: string): string;\n  pour(cup: unknown): unknown {\n    return cup;\n  }\n}\n',
    'unknown',
  ],
  [
    'a quoted class method',
    "export class PourError extends Error {\n  'pour'(cup: string): string;\n  'pour'(cup: unknown): unknown {\n    return cup;\n  }\n}\n",
    'unknown',
  ],
  [
    'a computed class method named by a string',
    "export class PourError extends Error {\n  ['pour'](cup: string): string;\n  ['pour'](cup: unknown): unknown {\n    return cup;\n  }\n}\n",
    'unknown',
  ],
  [
    'a class method named by a string and by a name',
    "export class PourError extends Error {\n  pour(cup: string): string;\n  ['pour'](cup: unknown): unknown {\n    return cup;\n  }\n}\n",
    'unknown',
  ],
  [
    'a static class method',
    'export class PourError extends Error {\n  static pour(cup: string): string;\n  static pour(cup: unknown): unknown {\n    return cup;\n  }\n}\n',
    'unknown',
  ],
])('it reports an overload set in %s whose implementation returns %s', async (_, source, type) => {
  const result = await runLint(source, { 'zgeoff/no-unknown-overload': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-unknown-overload)');
  expect(result.stdout).toInclude(`returns \`${type}\``);
});

test('it tells the agent to write one honest signature or call a std helper', async () => {
  const source =
    'function pour(cup: string): string;\nfunction pour(cup: unknown): unknown {\n  return cup;\n}\n';

  const result = await runLint(source, { 'zgeoff/no-unknown-overload': 'error' });

  expect(result.stdout).toInclude('Write one honestly typed signature');
  expect(result.stdout).toInclude('`@zgeoff/std` helper');
});

test.each([
  [
    'an implementation that returns the overloads type',
    'function pour(cup: string): string;\nfunction pour(cup: number): number;\nfunction pour(cup: string | number): string | number {\n  return cup;\n}\n',
  ],
  [
    'a function with no overloads that returns unknown',
    'export function pour(cup: string): unknown {\n  return cup;\n}\n',
  ],
  [
    'overloads that all return unknown',
    'function pour(cup: string): unknown;\nfunction pour(cup: unknown): unknown {\n  return cup;\n}\n',
  ],
  [
    'overloads of another name',
    'function pour(cup: string): string;\nfunction drain(cup: unknown): unknown {\n  return cup;\n}\n',
  ],
  [
    'an instance method whose static namesake has the overloads',
    'export class PourError extends Error {\n  static pour(cup: string): string;\n  static pour(cup: number): string;\n  static pour(cup: string | number): string {\n    return String(cup);\n  }\n  pour(cup: unknown): unknown {\n    return cup;\n  }\n}\n',
  ],
])('it leaves %s alone', async (_, source) => {
  const result = await runLint(source, { 'zgeoff/no-unknown-overload': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it reports an overload set whose implementation returns unknown, through oxlint', async () => {
  const result = await runOxlintSource(
    'function pour(cup: string): string;\nfunction pour(cup: unknown): unknown {\n  return cup;\n}\n',
    { 'zgeoff/no-unknown-overload': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-unknown-overload)');
});
