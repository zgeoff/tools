import { expect, test } from 'bun:test';
import { join } from 'node:path';
import type { CommandResult, RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { warnSlowRun } from './warn-slow-run.ts';

interface SetupOptions {
  // Each run job as its name, start minute and end minute.
  readonly jobs: readonly (readonly [string, number, number])[];

  readonly isFileMissing?: boolean;
}

function setupTest(options: SetupOptions) {
  const workflowText = [
    'jobs:',
    '  checks:',
    '    uses: zgeoff/tools/.github/workflows/checks.yml@main',
    '  pr:',
    '    needs: [checks]',
    '    uses: zgeoff/tools/.github/workflows/pr-gate.yml@main',
    '',
  ].join('\n');

  const jobsText = options.jobs
    .map(([name, startMinute, endMinute]) => {
      const startedAt = new Date(Date.UTC(2026, 0, 1, 0, startMinute)).toISOString();
      const completedAt = new Date(Date.UTC(2026, 0, 1, 0, endMinute)).toISOString();

      return `${JSON.stringify({ name, started_at: startedAt, completed_at: completedAt })}\n`;
    })
    .join('');

  const argvs: (readonly string[])[] = [];
  const printed: string[] = [];

  const runCommand: RunCommand = (argv) => {
    argvs.push(argv);

    const result: CommandResult = argv.some((arg) => arg.includes('/contents/'))
      ? {
          exitCode: options.isFileMissing === true ? 1 : 0,
          stdout: workflowText,
          stderr: 'not found',
        }
      : { exitCode: 0, stdout: jobsText, stderr: '' };

    return Promise.resolve(result);
  };

  const run = () =>
    warnSlowRun({
      cwd: '/work',
      env: {
        REPO: 'acme/widgets',
        RUN_ID: '42',
        RUN_ATTEMPT: '2',
        WORKFLOW_REF: 'acme/widgets/.github/workflows/pr.yml@refs/pull/7/merge',
        GITHUB_WORKFLOW_SHA: 'c'.repeat(40),
      },
      runCommand,
      writeOutput: (text) => {
        printed.push(text);
      },
    });

  return { argvs, printed, run };
}

test('it warns with the minutes when the longest chain ran past 5', async () => {
  const ctx = setupTest({
    jobs: [
      ['checks / checks', 0, 5],
      ['pr / checks', 5, 7],
    ],
  });

  const exitCode = await ctx.run();

  expect({ exitCode, printed: ctx.printed }).toStrictEqual({
    exitCode: 0,
    printed: [expect.stringMatching(/^::warning::.*7\.0 minutes/u)],
  });
});

test('it reads the run attempt jobs and the workflow file at the run commit as data', async () => {
  const ctx = setupTest({ jobs: [['checks / checks', 0, 1]] });

  await ctx.run();

  expect(ctx.argvs.map((argv) => argv.find((arg) => arg.startsWith('repos/')))).toStrictEqual([
    'repos/acme/widgets/actions/runs/42/attempts/2/jobs',
    `repos/acme/widgets/contents/.github/workflows/pr.yml?ref=${'c'.repeat(40)}`,
  ]);
});

test('it prints nothing when the chain ran 5 minutes or less', async () => {
  const ctx = setupTest({
    jobs: [
      ['checks / checks', 0, 3],
      ['pr / checks', 3, 5],
    ],
  });

  await ctx.run();

  expect(ctx.printed).toStrictEqual([]);
});

test('it prints a notice and exits 0 when a read fails', async () => {
  const ctx = setupTest({ jobs: [], isFileMissing: true });

  const exitCode = await ctx.run();

  expect({ exitCode, printed: ctx.printed }).toStrictEqual({
    exitCode: 0,
    printed: [expect.stringMatching(/^::notice::/u)],
  });
});

test('it prints a notice and exits 0 when run as a script that cannot measure the run', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'warn-slow-run.ts'));
  const result = await run.runScript({});

  expect({
    exitCode: result.exitCode,
    isNotice: result.stdout.startsWith('::notice::'),
  }).toStrictEqual({
    exitCode: 0,
    isNotice: true,
  });
});
