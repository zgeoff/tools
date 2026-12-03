import { expect, test } from 'bun:test';
import { join } from 'node:path';
import type { CommandResult, RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { writeCIPlan } from './write-ci-plan.ts';

function setupTest(result: CommandResult) {
  const argvs: (readonly string[])[] = [];
  const outputs: string[] = [];
  const logged: string[] = [];

  const runCommand: RunCommand = (argv) => {
    argvs.push(argv);

    return Promise.resolve(result);
  };

  const run = () =>
    writeCIPlan({
      cwd: '/work',
      env: { CHEX: '@zgeoff/chex@9.9.9', GITHUB_OUTPUT: '/tmp/out' },
      runCommand,
      appendOutput: (_path, text) => {
        outputs.push(text);

        return Promise.resolve();
      },
      writeOutput: (text) => {
        logged.push(text);
      },
    });

  return { argvs, outputs, logged, run };
}

test('it writes the scripts, the node version and the timeout as step outputs', async () => {
  const ctx = setupTest({
    exitCode: 0,
    stdout: JSON.stringify({
      scripts: ['lint', 'test'],
      nodeVersion: '22',
      timeoutMinutes: 15,
      slowTests: [],
    }),
    stderr: '',
  });

  const exitCode = await ctx.run();

  expect({ exitCode, argvs: ctx.argvs, outputs: ctx.outputs }).toStrictEqual({
    exitCode: 0,
    argvs: [['bun', 'x', '@zgeoff/chex@9.9.9', 'ci-plan', '--json']],
    outputs: ['scripts=lint test\nnode-version=22\ntimeout-minutes=15\n'],
  });
});

test('it writes an empty node version when the plan has none', async () => {
  const ctx = setupTest({
    exitCode: 0,
    stdout: JSON.stringify({ scripts: [], nodeVersion: null, timeoutMinutes: 10, slowTests: [] }),
    stderr: '',
  });

  await ctx.run();

  expect(ctx.outputs).toStrictEqual(['scripts=\nnode-version=\ntimeout-minutes=10\n']);
});

test('it passes the error lines of a failed chex through and exits 1', async () => {
  const ctx = setupTest({
    exitCode: 1,
    stdout: 'noise\n::error::unknown key in ci.yml\n::error::script lint twice\n',
    stderr: '',
  });

  const exitCode = await ctx.run();

  expect({ exitCode, logged: ctx.logged, outputs: ctx.outputs }).toStrictEqual({
    exitCode: 1,
    logged: ['::error::unknown key in ci.yml\n::error::script lint twice\n'],
    outputs: [],
  });
});

test('it exits 1 with an error when chex prints no valid plan', async () => {
  const ctx = setupTest({ exitCode: 0, stdout: '{"scripts": "lint"}', stderr: '' });

  const exitCode = await ctx.run();

  expect({ exitCode, logged: ctx.logged, outputs: ctx.outputs }).toStrictEqual({
    exitCode: 1,
    logged: ['::error::chex ci-plan --json printed no valid plan\n'],
    outputs: [],
  });
});

test('it refuses a script name that holds a newline', async () => {
  const ctx = setupTest({
    exitCode: 0,
    stdout: JSON.stringify({
      scripts: ['lint\nevil=1'],
      nodeVersion: null,
      timeoutMinutes: 10,
      slowTests: [],
    }),
    stderr: '',
  });

  const exitCode = await ctx.run();

  expect({ exitCode, outputs: ctx.outputs }).toStrictEqual({ exitCode: 1, outputs: [] });
});

test('it fails with an error when run as a script with no CHEX', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'write-ci-plan.ts'));
  const result = await run.runScript({ GITHUB_OUTPUT: join(run.directory, 'output') });

  expect({
    exitCode: result.exitCode,
    isError: result.stdout.startsWith('::error::'),
  }).toStrictEqual({
    exitCode: 1,
    isError: true,
  });
});
