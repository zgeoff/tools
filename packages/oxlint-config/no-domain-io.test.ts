import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintReports } from './src/test-utils/run-oxlint-reports.ts';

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
    '`Bun.file` does I/O',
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
  ['a Bun call', "export const kettle = Bun.file('kettle.txt');\n", '`Bun.file` does I/O'],
  [
    'a read of process.env',
    'export const kettle = process.env.KETTLE;\n',
    '`process.env` reads the process',
  ],
  ['Date.now()', 'export const brewedAtMs = Date.now();\n', 'such as `deps.clock.now()`'],
  ['new Date()', 'export const brewedAt = new Date();\n', '`Date` can read the system clock'],
  [
    'new Date with no parentheses',
    'export const brewedAt = new Date;\n',
    '`Date` can read the system clock',
  ],
  [
    'new globalThis.Date()',
    'export const brewedAt = new globalThis.Date();\n',
    '`Date` can read the system clock',
  ],
  [
    'a Date() call',
    "export const brewedAt = Date('2026-01-01');\n",
    '`Date` can read the system clock',
  ],
  [
    'new Date with only a spread argument',
    'export function toDate(parts: number[]): Date {\n  return new Date(...parts);\n}\n',
    '`Date` can read the system clock',
  ],
  [
    'new Date with an empty array spread',
    'export const brewedAt = new Date(...[]);\n',
    '`Date` can read the system clock',
  ],
  [
    'Date.now read through an alias of globalThis',
    'const root = globalThis;\n\nexport const brewedAtMs = root.Date.now();\n',
    '`Date.now` can read the system clock',
  ],
  [
    'Date.now read through an alias of an alias of window',
    'const first = window;\nconst second = first;\n\nexport const brewedAtMs = second.Date.now();\n',
    '`Date.now` can read the system clock',
  ],
  [
    'Date destructured through an alias of globalThis',
    'const root = globalThis;\n\nexport const { Date: clock } = root;\n',
    '`Date` can read the system clock',
  ],
  [
    'Date.now beside Date.parse',
    "export const brewedAtMs = Date.now() + Date.parse('2026');\n",
    '`Date.now` can read the system clock',
  ],
  [
    'Date.now destructured with Date.parse',
    'export const { now, parse } = Date;\n',
    '`Date.now` can read the system clock',
  ],
  ['Date passed as a value', 'export const clock = Date;\n', '`Date` can read the system clock'],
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
  [
    'process.exit',
    'export function stop() {\n  process.exit(1);\n}\n',
    '`process.exit` reads the process',
  ],
  ['Bun.spawn', "export const child = Bun.spawn(['git']);\n", '`Bun.spawn` does I/O'],
  [
    'Bun.nanoseconds',
    'export const tick = Bun.nanoseconds();\n',
    '`Bun.nanoseconds` uses the system clock',
  ],
  ['Bun.sleep', 'export const wait = Bun.sleep(10);\n', '`Bun.sleep` uses the system clock'],
  [
    'Bun.randomUUIDv7',
    'export const id = Bun.randomUUIDv7();\n',
    '`Bun.randomUUIDv7` draws on system randomness',
  ],
  [
    'Bun.password',
    "export const digest = Bun.password.hash('tea');\n",
    '`Bun.password` draws on system randomness',
  ],
  ['the Bun global used whole', 'export const runtime = Bun;\n', '`Bun` is used whole'],
  [
    'a computed member of Bun',
    "export function pick(name: 'hash') {\n  return Bun[name];\n}\n",
    '`Bun` is used whole',
  ],
  [
    'file destructured from Bun',
    'const { file } = Bun;\n\nexport const open = file;\n',
    '`Bun.file` does I/O',
  ],
  [
    'globalThis.Bun.file',
    "export const kettle = globalThis.Bun.file('kettle.txt');\n",
    '`Bun.file` does I/O',
  ],
  [
    'file read off a namespace import of bun',
    "import * as runtime from 'bun';\n\nexport const open = runtime.file;\n",
    '`Bun.file` does I/O',
  ],
  [
    'a namespace import of bun used whole',
    "import * as runtime from 'bun';\n\nexport const all = runtime;\n",
    '`bun` is used whole',
  ],
  ['write re-exported from bun', "export { write } from 'bun';\n", '`Bun.write` does I/O'],
  ['an export star from bun', "export * from 'bun';\n", '`bun` is used whole'],
  [
    'sleep destructured from a dynamic import of bun',
    "const { sleep } = await import('bun');\n\nexport const wait = sleep;\n",
    '`Bun.sleep` uses the system clock',
  ],
  [
    'an allow hint on every message',
    'export const brewedAtMs = Date.now();\n',
    "When this call reaches nothing outside the module, add it to the rule's `allow` option in `.oxlintrc.json`, with the reason.",
  ],
  [
    'a namespace import of bun exported whole',
    "import * as runtime from 'bun';\n\nexport { runtime };\n",
    '`bun` is used whole',
  ],
  [
    'a dynamic import of bun read through then',
    "export const open = import('bun').then((runtime) => runtime.file);\n",
    '`bun` is used whole',
  ],
  [
    'file read off a wrapped dynamic import of bun',
    "export const open = (await (import('bun')!)).file;\n",
    '`Bun.file` does I/O',
  ],
  [
    'file read off an import-equals of bun',
    "import runtime = require('bun');\n\nexport const open = runtime.file;\n",
    '`Bun.file` does I/O',
  ],
  [
    'file destructured from Bun off globalThis',
    'const {\n  Bun: { file },\n} = globalThis;\n\nexport const open = file;\n',
    '`Bun.file` does I/O',
  ],
  [
    'env destructured from process off globalThis',
    'const {\n  process: { env },\n} = globalThis;\n\nexport const settings = env;\n',
    '`process.env` reads the process',
  ],
  ['Bun.Image', "export const image = new Bun.Image('tea.png');\n", '`Bun.Image` does I/O'],
  [
    'Bun.gc',
    'export function collect() {\n  Bun.gc(true);\n}\n',
    '`Bun.gc` acts on the whole process. Call it from the entry point of an app or a service.',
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

test.each([
  'modules/tea/src/brew.test.ts',
  'modules/tea/src/brew.test.tsx',
  'modules/tea/src/brew.test.js',
  'modules/tea/src/brew.test.jsx',
  'modules/tea/src/brew.browser.test.ts',
  'modules/tea/src/test-utils/build-stub-kettle.ts',
  'modules/tea/src/test-utils/kettles/build-stub-kettle.ts',
  'libs/steep/src/steep.test.ts',
  'libs/steep/src/test-utils/start-kettle-server.ts',
])('it accepts I/O in the test code %s', async (path) => {
  const source =
    "import { readFile } from 'node:fs/promises';\n\nexport const read = readFile;\nexport const nowMs = Date.now() + process.pid;\n";

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/no-domain-io': 'error' });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toContain('zgeoff(no-domain-io)');
});

test.each([
  ['modules/tea/src/brew.test.ts', 'modules/tea/src/brew.ts'],
  ['modules/tea/src/test-utils/build-stub-kettle.ts', 'modules/tea/src/build-kettle.ts'],
  ['libs/steep/src/steep.test.ts', 'libs/steep/src/steep.ts'],
  ['libs/steep/src/test-utils/start-kettle-server.ts', 'libs/steep/src/start-kettle.ts'],
  ['modules/tea/src/brew.test.ts', 'modules/tea/src/latest.ts'],
  ['modules/tea/src/brew.test.ts', 'modules/tea/src/test.ts'],
])('it reports I/O in the production file beside %s: %s', async (testPath, path) => {
  const source = 'export const brewedAtMs = Date.now();\n';

  const result = await runLintTree({ [testPath]: source, [path]: source }, path, {
    'zgeoff/no-domain-io': 'error',
  });

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-domain-io)'),
  });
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
  ['Date.parse', "export const brewedAtMs = Date.parse('2026-01-01');\n"],
  ['Date.UTC', 'export const brewedAtMs = Date.UTC(2026, 0, 1);\n'],
  ['Date.parse read off globalThis', "export const brewedAtMs = globalThis.Date.parse('2026');\n"],
  ['Date.parse and Date.UTC destructured', 'export const { parse, UTC } = Date;\n'],
  [
    'Date.parse destructured off globalThis with a default',
    'export const { Date: { parse } = { parse: Number } } = globalThis;\n',
  ],
  [
    'Date.parse read through an alias of globalThis',
    "const root = globalThis;\n\nexport const brewedAtMs = root.Date.parse('2026');\n",
  ],
  [
    'Date.now read off a let that starts as globalThis',
    'let root: { Date: { now(): number } } = globalThis;\n\nroot = { Date: { now: () => 0 } };\n\nexport const brewedAtMs = root.Date.now();\n',
  ],
  ['a property named Date', 'export const kettle = { Date: 1 };\n'],
  ['new Date with a string argument', "export const brewedAt = new Date('2026-01-01');\n"],
  [
    'new Date with a number the module holds',
    'export const year = new Date(0).getUTCFullYear();\n',
  ],
  [
    'new Date with a variable argument',
    'export function toDate(brewedAtMs: number): Date {\n  return new Date(brewedAtMs);\n}\n',
  ],
  ['new Date with several arguments', 'export const brewedAt = new Date(2026, 0, 1);\n'],
  [
    'new Date with a spread argument beside a plain one',
    'export function toDate(parts: number[]): Date {\n  return new Date(0, ...parts);\n}\n',
  ],
  ['new globalThis.Date with an argument', 'export const brewedAt = new globalThis.Date(0);\n'],
  ['new Date! with an argument', 'export const brewedAt = new Date!(0);\n'],
  ['a type-only re-export specifier', "export { type Stats } from 'node:fs';\n"],
  [
    'an import of the sqlite npm package',
    "import sqlite from 'sqlite';\n\nexport const open = sqlite;\n",
  ],
  ['Bun.hash', "export const digest = Bun.hash('tea');\n"],
  ['Bun.Glob', "export const glob = new Bun.Glob('*.ts');\n"],
  [
    'a member of Bun that the deny list does not name',
    "export const width = Bun.stringWidth('tea');\n",
  ],
  ['hash imported from bun', "import { hash } from 'bun';\n\nexport const digest = hash('tea');\n"],
  [
    'hash read off a namespace import of bun',
    "import * as runtime from 'bun';\n\nexport const digest = runtime.hash('tea');\n",
  ],
  [
    'a type read off a namespace import of bun',
    "import * as runtime from 'bun';\n\nexport type Child = ReturnType<typeof runtime.spawn>;\n",
  ],
  [
    'hash read off an import-equals of bun',
    "import runtime = require('bun');\n\nexport const digest = runtime.hash('tea');\n",
  ],
  [
    'hash destructured from Bun in a parameter default',
    'export const pick = ({ hash } = Bun) => hash;\n',
  ],
  [
    'hash read off an optional chain of globalThis.Bun',
    "export const digest = (globalThis?.Bun).hash('tea');\n",
  ],
  ['an assignment to Bun.file', 'Bun.file = () => null;\n'],
])('it accepts %s in a module', async (_, source) => {
  const result = await runLintTree(
    { 'modules/tea/src/brew.ts': source },
    'modules/tea/src/brew.ts',
    {
      'zgeoff/no-domain-io': 'error',
    },
  );

  expect(result.exitCode).toBe(0);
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
  expect(result.stdout).not.toContain('zgeoff(no-domain-io)');
});

test('it keeps the ban when the repo sets its own restricted globals and imports', async () => {
  const directory = await createLintTree(
    {
      '.oxlintrc.json': JSON.stringify({
        extends: [join(import.meta.dir, 'oxlintrc.json')],
        rules: {
          'no-restricted-globals': [
            'error',
            { name: 'event', message: 'Take the event as an argument.' },
          ],
          'no-restricted-imports': [
            'error',
            { paths: [{ name: 'lodash', message: 'Use the platform.' }] },
          ],
        },
      }),
      'modules/tea/src/brew.ts':
        "import { readFile } from 'node:fs';\n\nexport const read = readFile;\n",
    },
    {},
  );

  const reports = await runOxlintReports(directory, ['-c', '.oxlintrc.json']);

  expect(reports).toStrictEqual({
    'modules/tea/src/brew.ts': [
      expect.stringContaining('error unicorn(prefer-export-from)'),
      expect.stringContaining('error zgeoff(file-named-for-export)'),
      expect.stringContaining('error zgeoff(no-domain-io)'),
    ],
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

  expect(result.exitCode).toBe(0);
});

test.each(['<Bun.WebView />', '<globalThis.Bun.WebView />'])('it reports %s', async (element) => {
  const result = await runLintTree(
    { 'modules/tea/src/view.tsx': `export const view = ${element};\n` },
    'modules/tea/src/view.tsx',
    { 'zgeoff/no-domain-io': 'error' },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('`Bun.WebView` does I/O'),
  });
});

test('it accepts a JSX member of Bun that does no I/O', async () => {
  const result = await runLintTree(
    { 'modules/tea/src/glob.tsx': 'export const glob = <Bun.Glob />;\n' },
    'modules/tea/src/glob.tsx',
    { 'zgeoff/no-domain-io': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it reports a bun namespace aliased to an allowed name as bun', async () => {
  const result = await runLintTree(
    {
      'modules/tea/src/brew.ts': "import * as fetch from 'bun';\n\nexport const runtime = fetch;\n",
    },
    'modules/tea/src/brew.ts',
    { 'zgeoff/no-domain-io': ['error', { allow: ['fetch'] }] },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('`bun` is used whole'),
  });
});

test.each([
  ['Bun.file', "export const kettle = Bun.file('kettle.txt');\n"],
  ['Date.now', 'export const brewedAtMs = Date.now();\n'],
  ['process.nextTick', 'export function defer(run: () => void) {\n  process.nextTick(run);\n}\n'],
  ['node:os', "import { EOL } from 'node:os';\n\nexport const newline = EOL;\n"],
])('it accepts %s when the allow option names it', async (name, source) => {
  const result = await runLintTree(
    { 'modules/tea/src/brew.ts': source },
    'modules/tea/src/brew.ts',
    {
      'zgeoff/no-domain-io': ['error', { allow: [name] }],
    },
  );

  expect(result.exitCode).toBe(0);
});

test('it still reports a name the allow option leaves out', async () => {
  const result = await runLintTree(
    {
      'modules/tea/src/brew.ts': 'export const brewedAtMs = Date.now() + Date.prototype.valueOf;\n',
    },
    'modules/tea/src/brew.ts',
    { 'zgeoff/no-domain-io': ['error', { allow: ['Date.prototype'] }] },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('`Date.now` can read the system clock'),
  });
});

test('it accepts I/O in a file under testing/', async () => {
  const path = 'testing/kettle/src/read-brews.ts';

  const source =
    "import { readFile } from 'node:fs/promises';\n\nexport const read = readFile;\nexport const nowMs = Date.now() + process.pid;\n";

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/no-domain-io': 'error' });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toContain('zgeoff(no-domain-io)');
});
