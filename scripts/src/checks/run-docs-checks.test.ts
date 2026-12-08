import { expect, test } from 'bun:test';
import { join } from 'node:path';
import type { RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { runDocsChecks } from './run-docs-checks.ts';

function setupTest() {
  const argvs: (readonly string[])[] = [];
  const printed: string[] = [];

  const run = (env: Record<string, string>, exitCode = 0) => {
    const runLoggedCommand: RunCommand = (argv) => {
      argvs.push(argv);

      return Promise.resolve({ exitCode, stdout: '', stderr: '' });
    };

    return runDocsChecks({
      cwd: '/repo',
      env,
      runLoggedCommand,
      writeOutput: (text) => {
        printed.push(text);
      },
    });
  };

  return { argvs, printed, run };
}

test('it runs the docs checks', async () => {
  const ctx = setupTest();

  await ctx.run({ CHEX: '@zgeoff/chex@1.0.0' });

  expect(ctx.argvs).toStrictEqual([
    ['bun', 'x', '@zgeoff/chex@1.0.0', 'prose', 'length', 'links', 'readmes', 'skill'],
  ]);
});

test("it returns chex's exit code", async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run({ CHEX: '@zgeoff/chex@1.0.0' }, 3);

  expect(exitCode).toBe(3);
});

test('it fails with an error and runs nothing when CHEX is empty', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run({});

  expect({ exitCode, argvs: ctx.argvs, printed: ctx.printed }).toStrictEqual({
    exitCode: 1,
    argvs: [],
    printed: ['::error::the docs step needs CHEX\n'],
  });
});

test('it fails with an error when run as a script with no CHEX', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'run-docs-checks.ts'));
  const result = await run.runScript({});

  expect({
    exitCode: result.exitCode,
    isError: result.stdout.startsWith('::error::'),
  }).toStrictEqual({
    exitCode: 1,
    isError: true,
  });
});
