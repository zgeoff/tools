import { expect, test } from 'bun:test';
import { Visitor, parseSync } from 'oxc-parser';
import { runNameLeaksCheck } from './run-name-leaks-check.ts';

function setupTest() {
  const output: string[] = [];
  const errors: string[] = [];

  const run = (files: Readonly<Record<string, string>>, chexConfig: unknown) =>
    runNameLeaksCheck({
      readTrackedPaths: () => Promise.resolve(Object.keys(files)),
      readText: (path) => {
        const text = files[path];

        return text === undefined
          ? Promise.reject(new Error(`ENOENT: no such file, open '${path}'`))
          : Promise.resolve(text);
      },
      readChexConfig: () => Promise.resolve(chexConfig),
      readParser: () => Promise.resolve({ Visitor, parseSync }),
      writeOutput: (text) => {
        output.push(text);
      },
      writeError: (text) => {
        errors.push(text);
      },
    });

  return { output, errors, run };
}

test('it exits 0 and prints nothing when every name sits under an exception or an owned path', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run(
    {
      'packages/kettle/src/boil.ts': "export const kind = 'teapot';\n",
      'packages/kettle/src/spout/pour.ts': 'export const spoutAngle = 1;\n',
      'packages/kettle/src/boil.test.ts': "const kind = 'urn';\n",
      'packages/urn/src/fill.ts': "export const kind = 'urn';\n",
    },
    {
      nameLeaks: {
        folders: ['packages/kettle'],
        names: ['teapot', 'spout', 'urn'],
        exceptions: [{ where: 'packages/kettle/src/boil.ts', names: ['teapot'] }],
        owned: { spout: ['packages/kettle/src/spout'] },
      },
    },
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 0,
    output: [],
    errors: [],
  });
});

test('it prints each leak, each stale entry and the rule, and exits 1', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run(
    {
      'packages/kettle/src/boil.ts': "export const kind = 'teapot';\n",
      'packages/kettle/src/names.ts': "export const names = ['teapot'];\n",
    },
    {
      nameLeaks: {
        folders: ['packages/kettle'],
        names: ['teapot', 'urn'],
        skip: ['packages/kettle/src/names.ts'],
        plainWords: ['brew'],
        exceptions: [{ where: 'packages/kettle', names: ['urn'] }],
        owned: { teapot: ['packages/kettle/src/spout'] },
      },
    },
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 1,
    output: [
      "packages/kettle/src/boil.ts names teapot, which nameLeaks in chex.config.ts bans in the folders it reads. Move the code to where teapot belongs; list the path under teapot in owned when the code is teapot's own; or, when the word means something else here, add an exception with the reason.\n",
      'the exception for urn in packages/kettle matches nothing. Delete it.\n',
      'the owned path packages/kettle/src/spout of teapot holds no teapot name. Delete it.\n',
      expect.stringMatching(/^The check parses each file with oxc-parser.*plain words `brew`/u),
    ],
    errors: [],
  });
});

test('it exits 2 and names the config fault for a config it cannot read', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run({}, { nameLeaks: { names: ['teapot'] } });

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    output: [],
    errors: [
      'name-leaks: cannot read nameLeaks in chex.config.ts: folders is no list of strings\n',
    ],
  });
});

test('it exits 2 and names the file that does not parse', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run(
    { 'packages/kettle/src/boil.ts': 'export const = ;\n' },
    { nameLeaks: { folders: ['packages/kettle'], names: ['teapot'] } },
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    output: [],
    errors: [expect.stringMatching(/^name-leaks: cannot parse packages\/kettle\/src\/boil\.ts: /u)],
  });
});

test('it exits 2 for a folder that holds no file it reads', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run(
    { 'packages/kettle/src/boil.ts': 'export const boil = 1;\n' },
    { nameLeaks: { folders: ['packages/kettle', 'packages/kettel'], names: ['teapot'] } },
  );

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    output: [],
    errors: [
      'name-leaks: the folder packages/kettel holds no file the check reads; fix the path\n',
    ],
  });
});

test('it exits 2 and asks for the key when the chex config has no nameLeaks key', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run({ 'packages/kettle/src/boil.ts': 'export {};\n' }, {});

  expect({ exitCode, output: ctx.output, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    output: [],
    errors: [
      'name-leaks: chex.config.ts has no nameLeaks key; add one with the folders and names to check\n',
    ],
  });
});
