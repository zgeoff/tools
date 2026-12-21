import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

test.each([
  ['Date.now()', 'export const brewedAtMs = Date.now();\n', 'such as `deps.clock.now()`'],
  [
    'Date.now passed as a value',
    'export const readNow = Date.now;\n',
    'such as `deps.clock.now()`',
  ],
  [
    'globalThis.Date.now()',
    'export const brewedAtMs = globalThis.Date.now();\n',
    'such as `deps.clock.now()`',
  ],
  [
    'now destructured from Date',
    'const { now } = Date;\n\nexport const brewedAtMs = now();\n',
    'such as `deps.clock.now()`',
  ],
  ['new Date()', 'export const brewedAt = new Date();\n', 'such as `new Date(deps.clock.now())`'],
  [
    'new Date with only a spread argument',
    'export function toDate(parts: number[]) {\n  return new Date(...parts);\n}\n',
    'such as `new Date(deps.clock.now())`',
  ],
  [
    'Date.now read through an alias of globalThis',
    'const root = globalThis;\n\nexport const brewedAtMs = root.Date.now();\n',
    'such as `deps.clock.now()`',
  ],
  [
    'new Date with no parentheses',
    'export const brewedAt = new Date;\n',
    'such as `new Date(deps.clock.now())`',
  ],
  [
    'a Date() call',
    'export const brewedAt = Date();\n',
    'such as `new Date(deps.clock.now()).toString()`',
  ],
  [
    'a call of the global fetch',
    "export const reply = await fetch('https://kettle.example');\n",
    'whose factory takes `fetch`',
  ],
  [
    'the global fetch passed as a value',
    'export const send = fetch;\n',
    'whose factory takes `fetch`',
  ],
  [
    'globalThis.fetch',
    "export const reply = await globalThis.fetch('https://kettle.example');\n",
    'whose factory takes `fetch`',
  ],
  ['Bun.spawn', "export const child = Bun.spawn(['git', 'status']);\n", 'that calls `Bun.spawn`'],
  [
    'Bun.spawnSync',
    "export const child = Bun.spawnSync(['git', 'status']);\n",
    'that calls `Bun.spawn`',
  ],
  ['Bun.$', 'export const shell = Bun.$;\n', 'that calls `Bun.spawn`'],
  [
    'spawn destructured from Bun',
    "const { spawn } = Bun;\n\nexport const child = spawn(['git']);\n",
    'that calls `Bun.spawn`',
  ],
  [
    'spawn imported from bun',
    "import { spawn } from 'bun';\n\nexport const child = spawn(['git']);\n",
    'that calls `Bun.spawn`',
  ],
  [
    '$ imported from bun under another name',
    "import { $ as shell } from 'bun';\n\nexport const run = shell;\n",
    'that calls `Bun.spawn`',
  ],
  ['Date!.now()', 'export const brewedAtMs = Date!.now();\n', 'such as `deps.clock.now()`'],
  [
    'now destructured from Date by a template key',
    'const { [`now`]: now } = Date;\n\nexport const brewedAtMs = now();\n',
    'such as `deps.clock.now()`',
  ],
  [
    'spawn read off a namespace import of bun',
    "import * as runtime from 'bun';\n\nexport const run = runtime.spawn;\n",
    'that calls `Bun.spawn`',
  ],
  [
    'spawn read off a default import of bun',
    "import runtime from 'bun';\n\nexport const run = runtime.spawn;\n",
    'that calls `Bun.spawn`',
  ],
  [
    'spawn destructured from a dynamic import of bun',
    "const { spawn } = await import('bun');\n\nexport const run = spawn;\n",
    'that calls `Bun.spawn`',
  ],
  ['spawn re-exported from bun', "export { spawn as run } from 'bun';\n", 'that calls `Bun.spawn`'],
  [
    'fetch destructured from globalThis',
    'export const { fetch: send } = globalThis;\n',
    'whose factory takes `fetch`',
  ],
  ['global.fetch', 'export const send = global.fetch;\n', 'whose factory takes `fetch`'],
  [
    'a logical assignment that reads globalThis.fetch',
    'globalThis.fetch ||= async () => new Response();\n',
    'whose factory takes `fetch`',
  ],
  [
    'fetch destructured from globalThis in an assignment',
    'let send;\n({ fetch: send } = globalThis);\n\nexport const sender = send;\n',
    'whose factory takes `fetch`',
  ],
  ['globalThis!.fetch', 'export const send = globalThis!.fetch;\n', 'whose factory takes `fetch`'],
  [
    'Date.now() through an angle-bracket assertion',
    'export const brewedAtMs = (<DateConstructor>Date).now();\n',
    'such as `deps.clock.now()`',
  ],
  [
    'spawn destructured from a template-literal import of bun',
    'const { spawn } = await import(`bun`);\n\nexport const run = spawn;\n',
    'that calls `Bun.spawn`',
  ],
  ['an export star from bun', "export * from 'bun';\n", 'that calls `Bun.spawn`'],
])('it reports %s in an app', async (_, source, text) => {
  const result = await runLintTree({ 'apps/cli/src/brew.ts': source }, 'apps/cli/src/brew.ts', {
    'zgeoff/no-unported-call': 'error',
  });

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining(text),
  });
});

test.each([
  'services/api/src/brew.ts',
  'services/api/src/tea/main.ts',
  'services/api/main.ts',
  'apps/web/src/features/start-brew/start-brew.ts',
  'plugins/kettle/src/brew.ts',
  'plugins/kettle/src/server/index.ts',
  'plugins/kettle/src/main.ts',
  'plugins/kettle/src/start-kettle.ts',
  'plugins/kettle/src/index.tsx',
])('it reports Date.now() in %s', async (path) => {
  const result = await runLintTree({ [path]: 'export const brewedAtMs = Date.now();\n' }, path, {
    'zgeoff/no-unported-call': 'error',
  });

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-unported-call)'),
  });
});

test.each([
  ['new Date with an argument', 'export const brewedAt = new Date(1_700_000_000_000);\n'],
  ['another Date member', "export const brewedAtMs = Date.parse('2026-01-01');\n"],
  ['another Bun member', "export const digest = Bun.hash('kettle');\n"],
  [
    'a type-only import of spawn from bun',
    "import type { spawn } from 'bun';\n\nexport type Spawn = typeof spawn;\n",
  ],
  [
    'fetch and Bun.spawn in type positions',
    'export interface Ports {\n  readonly send: typeof fetch;\n  readonly run: typeof Bun.spawn;\n  readonly now: typeof Date.now;\n}\n',
  ],
  [
    'a fetch passed in as a dependency',
    "export function readKettle(deps: { fetch: typeof fetch }) {\n  return deps.fetch('https://kettle.example');\n}\n",
  ],
  [
    'a local binding named fetch',
    'export function brew(fetch: () => number): number {\n  return fetch();\n}\n',
  ],
  ['an assignment to globalThis.fetch', "globalThis.fetch = async () => new Response('tea');\n"],
])('it accepts %s in an app', async (_, source) => {
  const result = await runLintTree({ 'apps/cli/src/brew.ts': source }, 'apps/cli/src/brew.ts', {
    'zgeoff/no-unported-call': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test.each([
  ['an adapter', 'adapters/clock-system/src/create-system-clock.ts'],
  ['the main.ts of an app', 'apps/cli/src/main.ts'],
  ['the main.tsx of an app', 'apps/web/src/main.tsx'],
  ['the start file of a service', 'services/api/src/start-server.ts'],
  ['the entry file of a plugin', 'plugins/kettle/src/index.ts'],
  ['a test file of a plugin', 'plugins/kettle/src/brew.test.ts'],
  ['a file under testing/', 'testing/kettle/src/build-stub-clock.ts'],
  ['a test file', 'apps/cli/src/brew.test.ts'],
  ['a lane suite', 'apps/cli/src/brew.browser.test.ts'],
  ['a JavaScript test file', 'apps/cli/src/brew.test.js'],
  ['a spec file', 'apps/cli/src/brew.spec.ts'],
  ['a test-utils folder', 'apps/cli/src/test-utils/build-stub-clock.ts'],
  ['a test file of a service', 'services/api/src/brew.test.tsx'],
  ['a JSX test file', 'services/api/src/brew.test.jsx'],
  ['a nested test-utils folder of a service', 'services/api/src/test-utils/clocks/build-clock.ts'],
  ['an e2e folder of an app', 'apps/cli/e2e/brew.ts'],
  ['a module, which zgeoff/no-domain-io judges', 'modules/tea/src/brew.ts'],
  ['a lib, which zgeoff/no-domain-io judges', 'libs/steep/src/steep.ts'],
  ['a test file of a module', 'modules/tea/src/brew.test.ts'],
  ['a test-utils folder of a module', 'modules/tea/src/test-utils/build-stub-kettle.ts'],
  ['a test file of a lib', 'libs/steep/src/steep.test.ts'],
  ['a test-utils folder of a lib', 'libs/steep/src/test-utils/start-kettle-server.ts'],
  ['a file outside the layout folders', 'packages/tea/src/brew.ts'],
  ['a script', 'scripts/brew.ts'],
])('it accepts outside calls in %s', async (_, path) => {
  const source =
    "export const brewedAtMs = Date.now();\nexport const brewedAt = new Date();\nexport const reply = await fetch('https://kettle.example');\nexport const child = Bun.spawn(['git']);\n";

  const result = await runLintTree(
    { [path]: source, 'apps/cli/package.json': '{}', 'apps/web/package.json': '{}' },
    path,
    { 'zgeoff/no-unported-call': 'error' },
  );

  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toContain('zgeoff(no-unported-call)');
});

test.each([
  ['apps/cli/src/brew.test.ts', 'apps/cli/src/brew.ts'],
  ['apps/cli/src/test-utils/build-stub-clock.ts', 'apps/cli/src/build-clock.ts'],
  ['services/api/src/brew.test.ts', 'services/api/src/brew.ts'],
  ['services/api/src/test-utils/build-stub-clock.ts', 'services/api/src/build-clock.ts'],
  ['apps/cli/src/brew.test.ts', 'apps/cli/src/latest.ts'],
  ['apps/cli/src/brew.test.ts', 'apps/cli/src/test.ts'],
])('it reports an outside call in the production file beside %s: %s', async (testPath, path) => {
  const source = 'export const brewedAtMs = Date.now();\n';

  const result = await runLintTree({ [testPath]: source, [path]: source }, path, {
    'zgeoff/no-unported-call': 'error',
  });

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-unported-call)'),
  });
});

test.each([
  ['its whole path', 'services/api/src/migrations/013-add-brews.ts'],
  ['a * within a folder', 'services/api/src/migrations/013-*.ts'],
  ['a ** across folders', 'services/**/013-add-brews.ts'],
])('it accepts a file that the ignore option names by %s', async (_, glob) => {
  const result = await runLintTree(
    { 'services/api/src/migrations/013-add-brews.ts': 'export const brewedAtMs = Date.now();\n' },
    'services/api/src/migrations/013-add-brews.ts',
    { 'zgeoff/no-unported-call': ['error', { ignore: [glob] }] },
  );

  expect(result.exitCode).toBe(0);
});

test.each([
  ['another file in the folder', 'services/api/src/migrations/013-*.ts'],
  ['a * that would cross a folder', 'services/*/014-add-cups.ts'],
  ['a path below the package folder', 'src/migrations/014-add-cups.ts'],
])('it reports a file when the ignore option names %s', async (_, glob) => {
  const result = await runLintTree(
    { 'services/api/src/migrations/014-add-cups.ts': 'export const brewedAtMs = Date.now();\n' },
    'services/api/src/migrations/014-add-cups.ts',
    { 'zgeoff/no-unported-call': ['error', { ignore: [glob] }] },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-unported-call)'),
  });
});

test.each([
  ['an unknown key', { ignored: ['services/api/src/migrations/013-add-brews.ts'] }],
  ['an entry that is no string', { ignore: [13] }],
  ['an empty entry', { ignore: [''] }],
  ['a string in place of the list', { ignore: 'services/api/src/migrations/013-add-brews.ts' }],
])('it refuses an ignore option with %s', async (_, option) => {
  const result = await runOxlintTree(
    { 'services/api/src/migrations/013-add-brews.ts': 'export const brewedAt = 1;\n' },
    'services/api/src/migrations/013-add-brews.ts',
    { 'zgeoff/no-unported-call': ['error', option] },
  );

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining("Options validation failed for rule 'zgeoff/no-unported-call'"),
  });
});
