import { expect, test } from 'bun:test';
import { runShellScriptsCheck } from './run-shell-scripts-check.ts';

// Each file maps its path to the start of its text.
function setupTest() {
  const output: string[] = [];
  const errors: string[] = [];

  const run = (
    files: Readonly<Record<string, string>>,
    chexConfig: unknown,
    readChexConfig = () => Promise.resolve(chexConfig),
  ) =>
    runShellScriptsCheck({
      readTrackedPaths: () => Promise.resolve(Object.keys(files)),
      readHead: (path) => files[path] ?? '',
      readChexConfig,
      writeOutput: (text) => {
        output.push(text);
      },
      writeError: (text) => {
        errors.push(text);
      },
    });

  return { output, errors, run };
}

test('it exits 0 and prints nothing when the config allows every shell script', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run(
    { 'deploy/brew.sh': '', 'bin/pour': '#!/bin/sh\n', 'src/boil.ts': 'export {};\n' },
    {
      shellScripts: {
        allowed: { 'deploy/brew.sh': 'runs with no Bun', 'bin/pour': 'runs before the install' },
      },
    },
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 0,
    output: [],
    errors: [],
  });
});

test.each([
  ['brew.sh', ''],
  ['BREW.SH', ''],
  ['brew.bats', ''],
  ['brew', '#!/bin/sh\n'],
  ['brew', '#!/usr/bin/env bash\n'],
  ['brew', '#!/usr/bin/env -S bats --tap\n'],
  ['brew.tmpl', '#!/bin/sh\n'],
])('it prints a fault and exits 1 for %s, which opens with %j', async (path, head) => {
  const ctx = setupTest();

  const exitCode = await ctx.run({ [path]: head }, { shellScripts: { allowed: {} } });

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 1,
    output: [expect.toStartWith(`${path} is a shell script, `)],
    errors: [],
  });
});

test.each([
  ['brew.ts', '#!/usr/bin/env bun\n'],
  ['brew', '#!/bin/zsh\n'],
  ['brew.md', '# Brew\n'],
])('it exits 0 for %s, which opens with %j', async (path, head) => {
  const ctx = setupTest();

  const exitCode = await ctx.run({ [path]: head }, { shellScripts: { allowed: {} } });

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 0,
    output: [],
    errors: [],
  });
});

test.each([['brew.bats'], ['brew']])('it asks for a bun test in place of %s', async (path) => {
  const ctx = setupTest();

  const exitCode = await ctx.run(
    { [path]: '#!/usr/bin/env bats\n' },
    { shellScripts: { allowed: {} } },
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 1,
    output: [expect.toInclude('Write it as a bun test, or add its path')],
    errors: [],
  });
});

test.each(['deploy/gone.sh', 'deploy/boil.ts', 'deploy', 'deploy/', 'deploy/*.sh', '**/*.sh'])(
  'it prints the stale entry %s beside the script it does not allow, and exits 1',
  async (entry) => {
    const ctx = setupTest();

    const exitCode = await ctx.run(
      { 'deploy/brew.sh': '', 'deploy/boil.ts': 'export {};\n' },
      { shellScripts: { allowed: { [entry]: 'runs with no Bun' } } },
    );

    expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
      exitCode: 1,
      output: [
        expect.toStartWith('deploy/brew.sh is a shell script, '),
        expect.toInclude('which names no tracked shell script.'),
      ],
      errors: [],
    });
  },
);

test.each([
  [
    {},
    'chex.config.ts has no shellScripts key; add one whose allowed object gives each shell script the repo keeps its reason',
  ],
  [
    { shellScripts: { allowed: { 'brew.sh': '' } } },
    'cannot read shellScripts in chex.config.ts: allowed gives no reason for "brew.sh"; say why it must stay a shell script',
  ],
  [
    { shellScripts: { allowed: { '../brew.sh': 'kept' } } },
    'cannot read shellScripts in chex.config.ts: "../brew.sh" is no path inside the repo',
  ],
])('it exits 2 for the chex config %j', async (chexConfig, reason) => {
  const ctx = setupTest();

  const exitCode = await ctx.run({ 'brew.sh': '' }, chexConfig);

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    output: [],
    errors: [`shell-scripts: ${reason}\n`],
  });
});

test('it exits 2 when the chex config cannot be read', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run({}, {}, () =>
    Promise.reject(new Error('no chex.config.ts at the repo root')),
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    output: [],
    errors: ['shell-scripts: no chex.config.ts at the repo root\n'],
  });
});
