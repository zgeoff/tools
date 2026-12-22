import { expect, test } from 'bun:test';
import { runLint } from './src/test-utils/run-lint.ts';
import { runOxlintSource } from './src/test-utils/run-oxlint-source.ts';

test.each([
  [
    'a type argument on a sql tag',
    'export const rows = sql<{ id: number }>`select id from plants`;\n',
  ],
  ['a type argument on a member sql tag', 'export const rows = db.sql<number>`select 1`;\n'],
  ['$castTo', 'export const rows = query.$castTo<Plant>();\n'],
  ['$narrowType', 'export const rows = query.$narrowType<{ name: string }>();\n'],
  ['$assertType', 'export const rows = query.$assertType<Plant>();\n'],
  ['a type argument on query()', "export const statement = sqlite.query<Plant, []>('select 1');\n"],
  ['a type argument on prepare()', "export const statement = sqlite.prepare<Plant>('select 1');\n"],
  ['a type argument on getObject()', "export const shape = config.getObject<Shape>('shape');\n"],
  [
    'a type argument on requireObject()',
    "export const shape = new Config().requireObject<Shape>('shape');\n",
  ],
  [
    'a type argument on getSecretObject()',
    "export const key = config.getSecretObject<Key>('key');\n",
  ],
  [
    'a type argument on requireSecretObject()',
    "export const key = config.requireSecretObject<Key>('key');\n",
  ],
  ['a computed method name', "export const statement = sqlite['query']<Plant>('select 1');\n"],
  ['an optional call', "export const statement = sqlite?.query<Plant>('select 1');\n"],
])('it flags %s', async (_label, source) => {
  const result = await runLint(source, { 'zgeoff/no-hidden-cast': 'error' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-hidden-cast)');
});

test.each([
  ['a sql tag with no type argument', 'export const rows = sql`select id from plants`;\n'],
  ['query() with no type argument', "export const statement = sqlite.query('select 1');\n"],
  ['getObject() with no type argument', "export const shape = config.getObject('shape');\n"],
  ['a type argument on another method', "export const rows = db.selectFrom<Plant>('plants');\n"],
  ['an as const assertion', "export const sizes = ['small', 'large'] as const;\n"],
  ['a satisfies check', "export const sizes = ['small', 'large'] satisfies string[];\n"],
])('it accepts %s', async (_label, source) => {
  const result = await runLint(source, { 'zgeoff/no-hidden-cast': 'error' });

  expect(result.stdout).not.toInclude('no-hidden-cast');
});

test('it tells a sql tag to read its result as unknown and parse it', async () => {
  const result = await runLint('export const rows = sql<number>`select 1`;\n', {
    'zgeoff/no-hidden-cast': 'error',
  });

  expect(result.stdout).toInclude('read the result as `unknown`, and parse it with zod');
});

test('it names the Kysely method that claims a type', async () => {
  const result = await runLint('export const rows = query.$castTo<Plant>();\n', {
    'zgeoff/no-hidden-cast': 'error',
  });

  expect(result.stdout).toInclude('`$castTo()` claims a type that Kysely never checks');
});

test('it flags a type argument on a sql tag, through oxlint', async () => {
  const result = await runOxlintSource('export const rows = sql<number>`select 1`;\n', {
    'zgeoff/no-hidden-cast': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-hidden-cast)');
});
