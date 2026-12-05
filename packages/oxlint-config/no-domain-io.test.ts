import { expect, test } from 'bun:test';
import { runLintExtendingShared } from './src/test-utils/run-lint-extending-shared.ts';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';

test.each([
  [
    'a node:fs/promises import',
    "import { readFile } from 'node:fs/promises';\n\nexport const read = readFile;\n",
    'Reach `node:fs/promises` through a port',
  ],
  [
    'a child_process import without the node: prefix',
    "import { spawn } from 'child_process';\n\nexport const run = spawn;\n",
    'Reach `child_process` through a port',
  ],
  [
    'a namespace import of node:http',
    "import * as http from 'node:http';\n\nexport const serve = http.createServer;\n",
    'Reach `node:http` through a port',
  ],
  [
    'a side-effect import of node:net',
    "import 'node:net';\n\nexport const ready = true;\n",
    'Reach `node:net` through a port',
  ],
  [
    'a re-export from node:https',
    "export { request } from 'node:https';\n",
    'Reach `node:https` through a port',
  ],
  ['an export star from node:os', "export * from 'node:os';\n", 'Reach `node:os` through a port'],
  [
    'a dynamic import of node:fs',
    "export async function load() {\n  return import('node:fs');\n}\n",
    'Reach `node:fs` through a port',
  ],
  [
    'a value import from bun',
    "import { file } from 'bun';\n\nexport const open = file;\n",
    'Reach `bun` through a port',
  ],
  [
    'a bun:sqlite import',
    "import { Database } from 'bun:sqlite';\n\nexport const open = Database;\n",
    'Reach `bun:sqlite` through a port',
  ],
  [
    'a call of the global fetch',
    "export async function readKettle() {\n  return fetch('https://kettle.example');\n}\n",
    'whose factory takes `fetch`',
  ],
  ['globalThis.fetch', 'export const send = globalThis.fetch;\n', 'whose factory takes `fetch`'],
  ['a Bun call', "export const kettle = Bun.file('kettle.txt');\n", 'instead of `Bun`'],
  [
    'a read of process.env',
    'export const kettle = process.env.KETTLE;\n',
    'Only the entry point of an app or a service reads `process`',
  ],
  ['Date.now()', 'export const brewedAtMs = Date.now();\n', 'such as `deps.clock.now()`'],
  [
    'new Date with an argument',
    "export const brewedAt = new Date('2026-01-01');\n",
    'such as `deps.clock.now()`',
  ],
  [
    'a node:v8 import',
    "import { writeHeapSnapshot } from 'node:v8';\n\nexport const write = writeHeapSnapshot;\n",
    'Reach `node:v8` through a port',
  ],
  [
    'a node:sqlite import',
    "import { DatabaseSync } from 'node:sqlite';\n\nexport const open = DatabaseSync;\n",
    'Reach `node:sqlite` through a port',
  ],
  [
    'a dynamic import of node:fs in a template literal',
    'export async function load() {\n  return import(`node:fs`);\n}\n',
    'Reach `node:fs` through a port',
  ],
  [
    'an import-equals require of node:fs',
    "import fs = require('node:fs');\n\nexport const read = fs.readFile;\n",
    'Reach `node:fs` through a port',
  ],
  [
    'fetch destructured from globalThis',
    'export const { fetch: send } = globalThis;\n',
    'whose factory takes `fetch`',
  ],
  ['global.fetch', 'export const send = global.fetch;\n', 'whose factory takes `fetch`'],
  ['process.exit', 'export function stop() {\n  process.exit(1);\n}\n', 'turns into an exit code'],
  [
    'new Date with a time the module holds',
    'export const year = new Date(0).getUTCFullYear();\n',
    'Format or split a time you already hold',
  ],
])('it reports %s in a module', async (_, source, text) => {
  const result = await runLintTree(
    { 'modules/tea/src/brew.ts': source },
    'modules/tea/src/brew.ts',
    {
      'zgeoff/no-domain-io': 'error',
    },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining(text),
  });
});

test('it reports a Date read in a lib', async () => {
  const result = await runLintTree(
    { 'libs/steep/src/steep.ts': 'export const steepedAtMs = Date.now();\n' },
    'libs/steep/src/steep.ts',
    { 'zgeoff/no-domain-io': 'error' },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-domain-io)'),
  });
});

test('it reports a Date read in a module test file', async () => {
  const result = await runLintTree(
    {
      'modules/tea/src/brew.ts': 'export const brew = 1;\n',
      'modules/tea/src/brew.test.ts':
        "import { expect, test } from 'bun:test';\n\ntest('it brews', () => {\n  expect(Date.now()).toBePositive();\n});\n",
    },
    'modules/tea/src/brew.test.ts',
    { 'zgeoff/no-domain-io': 'error' },
  );

  expect(result.exitCode).toBe(1);
});

test.each([
  [
    'a type-only import of node:fs',
    "import type { Stats } from 'node:fs';\n\nexport type Kettle = Stats;\n",
  ],
  [
    'an import whose specifiers are all type-only',
    "import { type Stats } from 'node:fs';\n\nexport type Kettle = Stats;\n",
  ],
  ['a type-only re-export', "export type { Stats } from 'node:fs';\n"],
  [
    'a node:path import',
    "import { join } from 'node:path';\n\nexport const path = join('a', 'b');\n",
  ],
  ['a bun:test import', "import { expect } from 'bun:test';\n\nexport const check = expect;\n"],
  [
    'Date, fetch, Bun and process in type positions',
    'export interface Ports {\n  readonly at: Date;\n  readonly send: typeof fetch;\n  readonly child: ReturnType<typeof Bun.spawn>;\n  readonly now: typeof Date.now;\n  readonly env: NodeJS.ProcessEnv;\n}\n',
  ],
  [
    'a local binding named fetch',
    'export function brew(fetch: () => number): number {\n  return fetch();\n}\n',
  ],
  ['a property named Date', 'export const kettle = { Date: 1 };\n'],
  ['a type-only re-export specifier', "export { type Stats } from 'node:fs';\n"],
  [
    'an import of the sqlite npm package',
    "import sqlite from 'sqlite';\n\nexport const open = sqlite;\n",
  ],
])('it accepts %s in a module', async (_, source) => {
  const result = await runLintTree(
    { 'modules/tea/src/brew.ts': source },
    'modules/tea/src/brew.ts',
    {
      'zgeoff/no-domain-io': 'error',
    },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout: expect.not.stringContaining('no-domain-io'),
  });
});

test.each([
  'adapters/clock-system/src/clock.ts',
  'apps/cli/src/brew.ts',
  'packages/tea/src/brew.ts',
])('it accepts I/O in %s', async (path) => {
  const source =
    "import { readFile } from 'node:fs/promises';\n\nexport const read = readFile;\nexport const nowMs = Date.now() + process.pid;\n";

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/no-domain-io': 'error' });

  expect(result.exitCode).toBe(0);
});

test('it keeps the ban when the repo sets its own restricted globals and imports', async () => {
  const result = await runLintExtendingShared(
    {
      'modules/tea/src/brew.ts':
        "import { readFile } from 'node:fs';\n\nexport const read = readFile;\n",
    },
    'modules/tea/src/brew.ts',
    {
      'no-restricted-globals': [
        'error',
        { name: 'event', message: 'Take the event as an argument.' },
      ],
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'lodash', message: 'Use the platform.' }] },
      ],
    },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-domain-io)'),
  });
});

test('it accepts a module augmentation in a declaration file', async () => {
  const result = await runLintTree(
    {
      'modules/tea/src/fs.d.ts':
        "import 'node:fs';\n\ndeclare module 'node:fs' {\n  export interface Kettle {\n    readonly ready: boolean;\n  }\n}\n",
    },
    'modules/tea/src/fs.d.ts',
    { 'zgeoff/no-domain-io': 'error' },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 0,
    stdout: expect.not.stringContaining('no-domain-io'),
  });
});
