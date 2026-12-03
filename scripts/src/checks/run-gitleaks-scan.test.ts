import { expect, test } from 'bun:test';
import { join } from 'node:path';
import type { RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { createStubCommand } from '../test-utils/create-stub-command.ts';
import { runGitleaksScan } from './run-gitleaks-scan.ts';

function setupTest(exitCode: number) {
  const base = 'a'.repeat(40);
  const head = 'b'.repeat(40);
  const argvs: (readonly string[])[] = [];
  const logged: string[] = [];

  const runLoggedCommand: RunCommand = (argv) => {
    argvs.push(argv);

    return Promise.resolve({ exitCode, stdout: '', stderr: '' });
  };

  const run = (env: Record<string, string>) =>
    runGitleaksScan({
      cwd: '/work',
      env,
      runLoggedCommand,
      writeOutput: (text) => {
        logged.push(text);
      },
    });

  return { base, head, argvs, logged, run };
}

test('it scans the pull request commits with a redacted json report and returns the exit code of gitleaks', async () => {
  const ctx = setupTest(1);

  const exitCode = await ctx.run({
    BASE_SHA: ctx.base,
    HEAD_SHA: ctx.head,
    RUNNER_TEMP: '/tmp/run',
  });

  expect({ exitCode, argvs: ctx.argvs }).toStrictEqual({
    exitCode: 1,
    argvs: [
      [
        'gitleaks',
        'git',
        `--log-opts=${ctx.base}..${ctx.head}`,
        '--redact',
        '--report-format',
        'json',
        '--report-path',
        '/tmp/run/gitleaks.json',
        '--exit-code',
        '1',
      ],
    ],
  });
});

test('it runs no scan when a commit is not a full hash', async () => {
  const ctx = setupTest(0);

  const exitCode = await ctx.run({
    BASE_SHA: '--all',
    HEAD_SHA: ctx.head,
    RUNNER_TEMP: '/tmp/run',
  });

  expect({ exitCode, argvs: ctx.argvs }).toStrictEqual({ exitCode: 2, argvs: [] });
});

test('it passes the commit range and the report path to gitleaks when run as a script', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'run-gitleaks-scan.ts'));
  const gitleaks = await createStubCommand(run.directory, 'gitleaks', []);

  const result = await run.runScript({
    BASE_SHA: 'a'.repeat(40),
    HEAD_SHA: 'b'.repeat(40),
    RUNNER_TEMP: run.directory,
  });

  expect({ exitCode: result.exitCode, calls: await gitleaks.readCalls() }).toStrictEqual({
    exitCode: 0,
    calls: [
      `git --log-opts=${'a'.repeat(40)}..${'b'.repeat(40)} --redact --report-format json --report-path ${join(run.directory, 'gitleaks.json')} --exit-code 1`,
    ],
  });
});
