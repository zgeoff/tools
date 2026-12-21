import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runLint } from './src/test-utils/run-lint.ts';
import { runOxlintSource } from './src/test-utils/run-oxlint-source.ts';

// the rule's names sit in rows rather than object keys, so this file passes
// the rule
test.each([
  ['a variable', 'export const NAME = 1;\n'],
  ['a loop variable', 'for (const NAME of [1]) {\n  globalThis.value = NAME;\n}\n'],
  ['a parameter', 'export function readPath(NAME: string): string {\n  return NAME;\n}\n'],
  [
    'a parameter with a default',
    "export function readPath(NAME = ''): string {\n  return NAME;\n}\n",
  ],
  [
    'a rest parameter',
    'export function readPaths(...NAME: string[]): string[] {\n  return NAME;\n}\n',
  ],
  ['an arrow parameter', 'export const paths = [1].map((NAME) => NAME);\n'],
  ['a destructured name', "const { NAME } = JSON.parse('{}');\n\nexport const value = NAME;\n"],
  ['a destructured alias', 'const { path: NAME } = { path: 1 };\n\nexport const value = NAME;\n'],
  ['a destructured rest', 'const { ...NAME } = { path: 1 };\n\nexport const value = NAME;\n'],
  ['an array element', 'const [NAME] = [1];\n\nexport const value = NAME;\n'],
  [
    'a destructured parameter',
    'export function readPath({ path: NAME }: { path: string }): string {\n  return NAME;\n}\n',
  ],
  [
    'a catch parameter',
    'export function readPath(): string {\n  try {\n    return String(globalThis);\n  } catch (NAME) {\n    return String(NAME);\n  }\n}\n',
  ],
  ['a function', 'export function NAME(): number {\n  return 1;\n}\n'],
  ['a function expression', 'export const readPath = function NAME(): number {\n  return 1;\n};\n'],
  ['a declared function', 'export declare function NAME(): number;\n'],
  ['a class', 'export class NAME {}\n'],
  ['a class expression', 'export const Paths = class NAME {};\n'],
  ['an enum', 'export enum NAME {\n  Root,\n}\n'],
  ['a namespace', 'export namespace NAME {\n  export const root = 1;\n}\n'],
  ['an object key', 'export const paths = { NAME: 1 };\n'],
  ['a quoted object key', "export const paths = { 'NAME': 1 };\n"],
  ['a computed string key', "export const paths = { ['NAME']: 1 };\n"],
  ['a computed template key', 'export const paths = { [`NAME`]: 1 };\n'],
  ['an object method', 'export const paths = {\n  NAME(): number {\n    return 1;\n  },\n};\n'],
  ['an object getter', 'export const paths = {\n  get NAME(): number {\n    return 1;\n  },\n};\n'],
  ['a class property', 'export class Paths {\n  NAME = 1;\n}\n'],
  ['a quoted class property', "export class Paths {\n  'NAME' = 1;\n}\n"],
  ['a static class property', 'export class Paths {\n  static NAME = 1;\n}\n'],
  ['an interface property', 'export interface Paths {\n  NAME: string;\n}\n'],
  ['a quoted interface property', "export interface Paths {\n  'NAME': string;\n}\n"],
  ['a type literal property', 'export type Paths = {\n  NAME: string;\n};\n'],
  ['an index signature parameter', 'export interface Paths {\n  [NAME: string]: number;\n}\n'],
  ['an accessor property', 'export class Paths {\n  accessor NAME = 1;\n}\n'],
  ['an abstract property', 'export abstract class Paths {\n  abstract NAME: string;\n}\n'],
  [
    'an abstract accessor property',
    'export abstract class Paths {\n  abstract accessor NAME: string;\n}\n',
  ],
  ['a parameter property', 'export class Reader {\n  constructor(public NAME: string) {}\n}\n'],
  ['a class method', 'export class Paths {\n  NAME(): number {\n    return 1;\n  }\n}\n'],
  ['a quoted class method', "export class Paths {\n  'NAME'(): number {\n    return 1;\n  }\n}\n"],
  ['an abstract method', 'export abstract class Paths {\n  abstract NAME(): number;\n}\n'],
  ['an interface method', 'export interface Paths {\n  NAME(): number;\n}\n'],
  ['a function type parameter', 'export type Reader = (NAME: string) => string;\n'],
  ['a constructor type parameter', 'export type MakeReader = new (NAME: string) => object;\n'],
  [
    'a method signature parameter',
    'export interface Reader {\n  readPath(NAME: string): string;\n}\n',
  ],
  ['a call signature parameter', 'export interface Reader {\n  (NAME: string): string;\n}\n'],
  [
    'a construct signature parameter',
    'export interface MakeReader {\n  new (NAME: string): object;\n}\n',
  ],
  ['a declared function parameter', 'export declare function readPath(NAME: string): string;\n'],
  [
    'an abstract method parameter',
    'export abstract class Reader {\n  abstract readPath(NAME: string): string;\n}\n',
  ],
  [
    'an overload parameter',
    'export class Reader {\n  readPath(NAME: string): string;\n  readPath(path: string): string {\n    return path;\n  }\n}\n',
  ],
  ['a getter', 'export class Paths {\n  get NAME(): number {\n    return 1;\n  }\n}\n'],
  ['a quoted getter', "export class Paths {\n  get 'NAME'(): number {\n    return 1;\n  }\n}\n"],
  [
    'a setter',
    'export class Paths {\n  set NAME(value: number) {\n    globalThis.value = value;\n  }\n}\n',
  ],
  ['an abstract getter', 'export abstract class Paths {\n  abstract get NAME(): number;\n}\n'],
  ['an abstract setter', 'export abstract class Paths {\n  abstract set NAME(value: number);\n}\n'],
  ['an interface getter', 'export interface Paths {\n  get NAME(): number;\n}\n'],
  ['an interface setter', 'export interface Paths {\n  set NAME(value: number);\n}\n'],
  ['an enum member', 'export enum Paths {\n  NAME,\n}\n'],
  ['a quoted enum member', "export enum Paths {\n  'NAME',\n}\n"],
  [
    'a named import alias',
    "import { readFile as NAME } from 'node:fs';\n\nexport const value = NAME;\n",
  ],
  ['a default import', "import NAME from 'node:fs';\n\nexport const value = NAME;\n"],
  ['a namespace import', "import * as NAME from 'node:fs';\n\nexport const value = NAME;\n"],
  ['a require import', "import NAME = require('node:fs');\n\nexport const value = NAME;\n"],
  [
    'a namespace alias import',
    'namespace Paths {\n  export const root = 1;\n}\n\nimport NAME = Paths.root;\n\nexport const value = NAME;\n',
  ],
  ['an export alias', 'const path = 1;\n\nexport { path as NAME };\n'],
  ['a quoted export alias', "const path = 1;\n\nexport { path as 'NAME' };\n"],
  ['a namespace re-export', "export * as NAME from 'node:fs';\n"],
  ['a member assignment', 'export const paths = { path: 1 };\n\npaths.NAME = 2;\n'],
  ['a computed member assignment', "export const paths = { path: 1 };\n\npaths['NAME'] = 2;\n"],
  [
    'a destructuring member assignment',
    'export const paths = { path: 1 };\n\n({ path: paths.NAME } = { path: 2 });\n',
  ],
  ['an array member assignment', 'export const paths = { path: 1 };\n\n[paths.NAME] = [2];\n'],
  [
    'a loop member assignment',
    'export const paths = { path: 1 };\n\nfor (paths.NAME of [2]) {\n  globalThis.value = paths;\n}\n',
  ],
] as const)('it reports an abbreviated name in %s', async (_place, template) => {
  const result = await runLint(template.replaceAll('NAME', 'src'), {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Rename `src` to `source`');
});

test.each([
  ['a private field', 'export class Paths {\n  #NAME = 1;\n}\n'],
  ['a private getter', 'export class Paths {\n  get #NAME(): number {\n    return 1;\n  }\n}\n'],
  ['a private method', 'export class Paths {\n  #NAME(): number {\n    return 1;\n  }\n}\n'],
] as const)('it reports an abbreviated name in %s', async (_place, template) => {
  const result = await runLint(template.replaceAll('NAME', 'src'), {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Rename `#src` to `source`');
});

test.each([
  ['a variable', 'export const NAME = 1;\n'],
  ['a loop variable', 'for (const NAME of [1]) {\n  globalThis.value = NAME;\n}\n'],
  ['a parameter', 'export function readPath(NAME: string): string {\n  return NAME;\n}\n'],
  [
    'a parameter with a default',
    "export function readPath(NAME = ''): string {\n  return NAME;\n}\n",
  ],
  [
    'a rest parameter',
    'export function readPaths(...NAME: string[]): string[] {\n  return NAME;\n}\n',
  ],
  ['an arrow parameter', 'export const paths = [1].map((NAME) => NAME);\n'],
  ['a destructured name', "const { NAME } = JSON.parse('{}');\n\nexport const value = NAME;\n"],
  ['a destructured alias', 'const { path: NAME } = { path: 1 };\n\nexport const value = NAME;\n'],
  ['a destructured rest', 'const { ...NAME } = { path: 1 };\n\nexport const value = NAME;\n'],
  ['an array element', 'const [NAME] = [1];\n\nexport const value = NAME;\n'],
  [
    'a destructured parameter',
    'export function readPath({ path: NAME }: { path: string }): string {\n  return NAME;\n}\n',
  ],
  [
    'a catch parameter',
    'export function readPath(): string {\n  try {\n    return String(globalThis);\n  } catch (NAME) {\n    return String(NAME);\n  }\n}\n',
  ],
  ['a function', 'export function NAME(): number {\n  return 1;\n}\n'],
  ['a function expression', 'export const readPath = function NAME(): number {\n  return 1;\n};\n'],
  ['a declared function', 'export declare function NAME(): number;\n'],
  ['a class', 'export class NAME {}\n'],
  ['a class expression', 'export const Paths = class NAME {};\n'],
  ['an enum', 'export enum NAME {\n  Root,\n}\n'],
  ['a namespace', 'export namespace NAME {\n  export const root = 1;\n}\n'],
  ['an object key', 'export const paths = { NAME: 1 };\n'],
  ['a quoted object key', "export const paths = { 'NAME': 1 };\n"],
  ['a computed string key', "export const paths = { ['NAME']: 1 };\n"],
  ['a computed template key', 'export const paths = { [`NAME`]: 1 };\n'],
  ['an object method', 'export const paths = {\n  NAME(): number {\n    return 1;\n  },\n};\n'],
  ['an object getter', 'export const paths = {\n  get NAME(): number {\n    return 1;\n  },\n};\n'],
  ['a class property', 'export class Paths {\n  NAME = 1;\n}\n'],
  ['a quoted class property', "export class Paths {\n  'NAME' = 1;\n}\n"],
  ['a static class property', 'export class Paths {\n  static NAME = 1;\n}\n'],
  ['an interface property', 'export interface Paths {\n  NAME: string;\n}\n'],
  ['a quoted interface property', "export interface Paths {\n  'NAME': string;\n}\n"],
  ['a type literal property', 'export type Paths = {\n  NAME: string;\n};\n'],
  ['an index signature parameter', 'export interface Paths {\n  [NAME: string]: number;\n}\n'],
  ['an accessor property', 'export class Paths {\n  accessor NAME = 1;\n}\n'],
  ['an abstract property', 'export abstract class Paths {\n  abstract NAME: string;\n}\n'],
  [
    'an abstract accessor property',
    'export abstract class Paths {\n  abstract accessor NAME: string;\n}\n',
  ],
  ['a parameter property', 'export class Reader {\n  constructor(public NAME: string) {}\n}\n'],
  ['a class method', 'export class Paths {\n  NAME(): number {\n    return 1;\n  }\n}\n'],
  ['a quoted class method', "export class Paths {\n  'NAME'(): number {\n    return 1;\n  }\n}\n"],
  ['an abstract method', 'export abstract class Paths {\n  abstract NAME(): number;\n}\n'],
  ['an interface method', 'export interface Paths {\n  NAME(): number;\n}\n'],
  ['a function type parameter', 'export type Reader = (NAME: string) => string;\n'],
  ['a constructor type parameter', 'export type MakeReader = new (NAME: string) => object;\n'],
  [
    'a method signature parameter',
    'export interface Reader {\n  readPath(NAME: string): string;\n}\n',
  ],
  ['a call signature parameter', 'export interface Reader {\n  (NAME: string): string;\n}\n'],
  [
    'a construct signature parameter',
    'export interface MakeReader {\n  new (NAME: string): object;\n}\n',
  ],
  ['a declared function parameter', 'export declare function readPath(NAME: string): string;\n'],
  [
    'an abstract method parameter',
    'export abstract class Reader {\n  abstract readPath(NAME: string): string;\n}\n',
  ],
  [
    'an overload parameter',
    'export class Reader {\n  readPath(NAME: string): string;\n  readPath(path: string): string {\n    return path;\n  }\n}\n',
  ],
  ['a getter', 'export class Paths {\n  get NAME(): number {\n    return 1;\n  }\n}\n'],
  ['a quoted getter', "export class Paths {\n  get 'NAME'(): number {\n    return 1;\n  }\n}\n"],
  [
    'a setter',
    'export class Paths {\n  set NAME(value: number) {\n    globalThis.value = value;\n  }\n}\n',
  ],
  ['an abstract getter', 'export abstract class Paths {\n  abstract get NAME(): number;\n}\n'],
  ['an abstract setter', 'export abstract class Paths {\n  abstract set NAME(value: number);\n}\n'],
  ['an interface getter', 'export interface Paths {\n  get NAME(): number;\n}\n'],
  ['an interface setter', 'export interface Paths {\n  set NAME(value: number);\n}\n'],
  ['an enum member', 'export enum Paths {\n  NAME,\n}\n'],
  ['a quoted enum member', "export enum Paths {\n  'NAME',\n}\n"],
  [
    'a named import alias',
    "import { readFile as NAME } from 'node:fs';\n\nexport const value = NAME;\n",
  ],
  ['a default import', "import NAME from 'node:fs';\n\nexport const value = NAME;\n"],
  ['a namespace import', "import * as NAME from 'node:fs';\n\nexport const value = NAME;\n"],
  ['a require import', "import NAME = require('node:fs');\n\nexport const value = NAME;\n"],
  [
    'a namespace alias import',
    'namespace Paths {\n  export const root = 1;\n}\n\nimport NAME = Paths.root;\n\nexport const value = NAME;\n',
  ],
  ['an export alias', 'const path = 1;\n\nexport { path as NAME };\n'],
  ['a quoted export alias', "const path = 1;\n\nexport { path as 'NAME' };\n"],
  ['a namespace re-export', "export * as NAME from 'node:fs';\n"],
  ['a member assignment', 'export const paths = { path: 1 };\n\npaths.NAME = 2;\n'],
  ['a computed member assignment', "export const paths = { path: 1 };\n\npaths['NAME'] = 2;\n"],
  [
    'a destructuring member assignment',
    'export const paths = { path: 1 };\n\n({ path: paths.NAME } = { path: 2 });\n',
  ],
  ['an array member assignment', 'export const paths = { path: 1 };\n\n[paths.NAME] = [2];\n'],
  [
    'a loop member assignment',
    'export const paths = { path: 1 };\n\nfor (paths.NAME of [2]) {\n  globalThis.value = paths;\n}\n',
  ],
  ['a private field', 'export class Paths {\n  #NAME = 1;\n}\n'],
  ['a private getter', 'export class Paths {\n  get #NAME(): number {\n    return 1;\n  }\n}\n'],
  ['a private method', 'export class Paths {\n  #NAME(): number {\n    return 1;\n  }\n}\n'],
])('it accepts a full name in %s', async (_place, template) => {
  const result = await runLint(template.replaceAll('NAME', 'source'), {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.stdout).not.toInclude('no-abbreviated-names');
});

test.each([
  [
    'a type-only import',
    "import type { Paths as src } from './paths.ts';\n\nexport type Value = src;\n",
  ],
  [
    'a type-only specifier',
    "import { type Paths as src } from './paths.ts';\n\nexport type Value = src;\n",
  ],
  [
    'a type-only default import',
    "import type src from './paths.ts';\n\nexport type Value = src;\n",
  ],
  [
    'a type-only require import',
    "import type src = require('./paths.ts');\n\nexport type Value = src;\n",
  ],
  [
    'a type-only export',
    "import type { Paths } from './paths.ts';\n\nexport type { Paths as src };\n",
  ],
  [
    'a type-only export specifier',
    "import type { Paths } from './paths.ts';\n\nexport { type Paths as src };\n",
  ],
  ['a type-only re-export', "export type * as src from './paths.ts';\n"],
  ['a computed key that reads a variable', 'export const paths = { [src]: 1 };\n'],
  [
    'a computed member that reads a variable',
    'export const paths = { path: 1 };\n\npaths[src] = 2;\n',
  ],
  [
    'a destructured key in a member assignment',
    "export const paths = { path: 1 };\n\n({ src: paths.path } = JSON.parse('{}'));\n",
  ],
  ['a quoted module name', "declare module 'src' {\n  export const root: number;\n}\n"],
  ['a type alias', 'export type src = string;\n'],
  ['a type parameter', 'export type Paths<src> = src[];\n'],
  ['a label', 'src: for (const path of [1]) {\n  globalThis.value = path;\n  break src;\n}\n'],
])('it accepts an abbreviated name in %s', async (_place, source) => {
  const result = await runLint(source, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.stdout).not.toInclude('no-abbreviated-names');
});

test('it accepts an abbreviation inside a longer name', async () => {
  const source = 'export const timeoutMs = 1;\nexport const srcPath = 2;\n';

  const result = await runLint(source, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test('it accepts a destructured key that an alias renames', async () => {
  const source =
    'const { src: source } = Object.fromEntries([["src", 1]]);\n\nexport const value = source;\n';

  const result = await runLint(source, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test('it accepts an abbreviated name read from another object', async () => {
  const source =
    'const paths = { source: 1 };\n\nexport const value = Reflect.get(paths, "src") ?? process.src;\n';

  const result = await runLint(source, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['ms', 'a unit suffix'],
        ]),
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test('it reports nothing when the config sets an empty names option', async () => {
  const result = await runLint('export const src = 1;\n', {
    'zgeoff/no-abbreviated-names': ['error', { names: {} }],
  });

  expect(result.exitCode).toBe(0);
});

test.each([
  [
    'a call of an import',
    "import { createMachine } from 'xstate';\n\nexport const machine = createMachine({ invoke: { src: 'count' } });\n",
  ],
  [
    'a member chain from a call of an import',
    "import { setup } from 'xstate';\n\nexport const machine = setup({}).createMachine({ invoke: { src: 'count' } });\n",
  ],
  [
    'a namespace import',
    "import * as xstate from 'xstate';\n\nexport const machine = xstate.createMachine({ invoke: { src: 'count' } });\n",
  ],
  [
    'a type literal inside the arguments of a call of an import',
    "import { createMachine } from 'xstate';\nimport type { Types } from './types.ts';\n\nexport const machine = createMachine({ types: {} satisfies Types<{ actors: { src: 'count' } }> });\n",
  ],
  [
    'a type literal as a type argument of an imported type',
    "import type { Actor } from 'xstate';\n\nexport type Counter = Actor<{ src: 'count' }>;\n",
  ],
  [
    'an interface that extends an imported type',
    "import type { Actor } from 'xstate';\n\nexport interface Counter extends Actor<{ src: 'count' }> {}\n",
  ],
])('it passes a key named src in %s when allowedKeys names xstate', async (_place, source) => {
  const result = await runLint(source, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([['src', '`source`']]),
        allowedKeys: [{ key: 'src', module: 'xstate' }],
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test.each([
  [
    'a call of another module',
    "import { createMachine } from 'other';\n\nexport const machine = createMachine({ invoke: { src: 'count' } });\n",
  ],
  [
    'a call that does not come from an import',
    "export const machine = createMachine({ invoke: { src: 'count' } });\n",
  ],
  [
    'an object outside any call of the module',
    "import { createMachine } from 'xstate';\n\nexport const machine = createMachine({});\n\nexport const other = { src: 'count' };\n",
  ],
  [
    'a parameter that shares the name of an import elsewhere',
    "import { setup } from 'xstate';\n\nexport const machine = setup({});\n\nexport function build(setup: (input: object) => number): number {\n  return setup({ src: 'count' });\n}\n",
  ],
  [
    'a constructor call of an imported class',
    "import { Machine } from 'xstate';\n\nexport const machine = new Machine({ invoke: { src: 'count' } });\n",
  ],
  [
    'a type literal of a type from another module',
    "import type { Actor } from 'other';\n\nexport type Counter = Actor<{ src: 'count' }>;\n",
  ],
  [
    'a key the entry does not name',
    "import { createMachine } from 'xstate';\n\nexport const machine = createMachine({ invoke: { dest: 'count' } });\n",
  ],
])('it reports a key in %s when allowedKeys names xstate', async (_place, source) => {
  const result = await runLint(source, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([
          ['src', '`source`'],
          ['dest', '`destination`'],
        ]),
        allowedKeys: [{ key: 'src', module: 'xstate' }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
});

test('it keeps the banned names when a config sets only allowedKeys', async () => {
  const result = await runOxlintSource('export const mgr = 1;\n', {
    'zgeoff/no-abbreviated-names': ['error', { allowedKeys: [{ key: 'src', module: 'xstate' }] }],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Rename `mgr` to `manager`');
});

test('it passes a key that a configured module entry names', async () => {
  const result = await runLint(
    "import { send } from 'courier';\n\nexport const parcel = send({ dest: 'depot' });\n",
    {
      'zgeoff/no-abbreviated-names': [
        'error',
        { allowedKeys: [{ key: 'dest', module: 'courier' }] },
      ],
    },
  );

  expect(result.exitCode).toBe(0);
});

test('it keeps the xstate src key when a config sets other allowedKeys', async () => {
  const result = await runLint(
    "import { createMachine } from 'xstate';\n\nexport const machine = createMachine({ invoke: { src: 'count' } });\n",
    {
      'zgeoff/no-abbreviated-names': [
        'error',
        { allowedKeys: [{ key: 'ms', files: ['proto/**'] }] },
      ],
    },
  );

  expect(result.exitCode).toBe(0);
});

test('it names the allowedKeys option in a report', async () => {
  const result = await runLint('export const input = { src: 1 };\n', {
    'zgeoff/no-abbreviated-names': ['error', { names: Object.fromEntries([['src', '`source`']]) }],
  });

  expect(result.stdout).toInclude('`allowedKeys` option of zgeoff/no-abbreviated-names');
});

test.each([
  ['a file that matches an allowedKeys glob', 'src/policy/acl.ts', 0],
  ['a file outside every allowedKeys glob', 'src/other/acl.ts', 1],
])('it handles a key named src in %s', async (_place, path, exitCode) => {
  const result = await runLintTree({ [path]: "export const rule = { src: 'a' };\n" }, path, {
    'zgeoff/no-abbreviated-names': [
      'error',
      {
        names: Object.fromEntries([['src', '`source`']]),
        allowedKeys: [{ key: 'src', files: ['src/policy/**'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(exitCode);
});
