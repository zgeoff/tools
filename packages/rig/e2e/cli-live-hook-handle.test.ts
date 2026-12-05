import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { run } from '@zgeoff/testing/process';
import { resolveProgram } from '../src/programs/index.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('rig-live-handle-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const repoRoot = join(directory, 'bakery');

  const rig = await resolveProgram('rig');

  return {
    repoRoot,
    gitEnv: readGitEnv(directory),
    rigModulePath: join(import.meta.dir, '..', 'src', 'index.ts'),
    runRig: (args: readonly string[]) =>
      run(rig.command, {
        args: [...args],
        cwd: repoRoot,
        env: { TMPDIR: tmpdir() },
        timeoutMs: 20_000,
      }),
  };
}

test('it exits with the run exit code when a start hook leaves a live interval behind', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repoRoot, {
    'package.json': '{"name":"bakery","private":true}',
    'rig.config.ts': [
      `import { defineRig } from '${ctx.rigModulePath}';`,
      '',
      "export default defineRig({ lanes: { kiln: { limit: '15s', start: 'test-utils/start-kiln.ts' } } });",
      '',
    ].join('\n'),
    'test-utils/start-kiln.ts': [
      'export default function startKiln() {',
      '  setInterval(() => {}, 1000);',
      '}',
      '',
    ].join('\n'),
    'src/oven.kiln.test.ts': [
      "import { expect, test } from 'bun:test';",
      '',
      "test('the kiln suite runs', () => { expect(2 + 2).toBe(5); });",
      '',
    ].join('\n'),
  });

  await runGit(ctx.repoRoot, ctx.gitEnv, ['init', '--quiet']);
  await runGit(ctx.repoRoot, ctx.gitEnv, ['add', '-A']);

  const result = await ctx.runRig(['kiln', 'src/oven.kiln.test.ts']);

  expect(result.exitCode).toBe(1);
});
