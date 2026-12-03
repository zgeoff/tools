import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { runAudit } from './run-audit.ts';

function setupTest(packageText: string) {
  const argvs: (readonly string[])[] = [];

  const run = (exitCode = 0) => {
    const runLoggedCommand: RunCommand = (argv) => {
      argvs.push(argv);

      return Promise.resolve({ exitCode, stdout: '', stderr: '' });
    };

    return runAudit({
      cwd: '/repo',
      env: {},
      runLoggedCommand,
      readText: (path) =>
        path === '/repo/package.json'
          ? Promise.resolve(packageText)
          : Promise.reject(new Error(path)),
    });
  };

  return { argvs, run };
}

test.each([
  [
    'the repo defines an audit script',
    '{"scripts":{"audit":"bun audit --prod"}}',
    ['bun', 'run', 'audit'],
  ],
  ['the repo defines no audit script', '{"scripts":{"test":"x"}}', ['bun', 'audit']],
  ['the audit script is empty', '{"scripts":{"audit":""}}', ['bun', 'audit']],
  ['package.json has no scripts', '{}', ['bun', 'audit']],
  ['package.json is invalid', '{not json', ['bun', 'audit']],
])('it runs %s as the command', async (_name, packageText, argv) => {
  const ctx = setupTest(packageText);

  await ctx.run();

  expect(ctx.argvs).toStrictEqual([argv]);
});

test("it returns the command's exit code", async () => {
  const ctx = setupTest('{}');

  const exitCode = await ctx.run(1);

  expect(exitCode).toBe(1);
});

test('it runs the audit script of package.json when run as a script', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'run-audit.ts'));

  await writeFile(
    join(run.directory, 'package.json'),
    JSON.stringify({ scripts: { audit: 'echo audited' } }),
  );

  const result = await run.runScript({});

  expect({ exitCode: result.exitCode, isAudited: result.stdout.includes('audited') }).toStrictEqual(
    {
      exitCode: 0,
      isAudited: true,
    },
  );
});
