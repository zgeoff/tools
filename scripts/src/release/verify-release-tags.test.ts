import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { runBashScript } from '../test-utils/run-bash-script.ts';

// Builds a clone with a main of three commits, and a side commit that main does not hold.
async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-verify-release-tags-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  await $`git init -q -b main ${directory}`.quiet();

  const commit = async (message: string) => {
    await $`git -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m ${message}`
      .cwd(directory)
      .quiet();

    const revision = await $`git rev-parse HEAD`.cwd(directory).quiet();

    return revision.stdout.toString().trim();
  };

  const first = await commit('first');
  const second = await commit('second');
  const third = await commit('third');

  const summaryPath = join(directory, 'summary.md');

  const runScript = (sha: string, outputs: Readonly<Record<string, string>>) =>
    runBashScript({
      script: fileURLToPath(new URL('verify-release-tags.sh', import.meta.url)),
      args: [sha],
      stubDirectory: directory,
      env: { RELEASE_OUTPUTS: JSON.stringify(outputs), GITHUB_STEP_SUMMARY: summaryPath },
      cwd: directory,
    });

  const readSummary = async () => {
    try {
      return await readFile(summaryPath, 'utf8');
    } catch {
      return '';
    }
  };

  return { first, second, third, runScript, readSummary };
}

test('it passes a release that names an ancestor of the tested commit', async () => {
  const ctx = await setupTest();

  const result = await ctx.runScript(ctx.third, {
    releases_created: 'true',
    'packages/std--sha': ctx.first,
    'packages/std--tag_name': 'std-v1.0.0',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: `std-v1.0.0 names ${ctx.first}, which the tested commit ${ctx.third} contains\n`,
    stderr: '',
  });
});

test('it passes a release that names the tested commit', async () => {
  const ctx = await setupTest();
  const result = await ctx.runScript(ctx.second, { sha: ctx.second, tag_name: 'v2.0.0' });

  expect(result.exitCode).toBe(0);
});

test('it warns, and passes, a release that names a commit newer than the tested one', async () => {
  const ctx = await setupTest();

  const result = await ctx.runScript(ctx.second, {
    'packages/std--sha': ctx.first,
    'packages/std--tag_name': 'std-v1.0.0',
    'packages/chex--sha': ctx.third,
    'packages/chex--tag_name': 'chex-v2.0.0',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      `std-v1.0.0 names ${ctx.first}, which the tested commit ${ctx.second} contains\n` +
      `::warning::chex-v2.0.0 names ${ctx.third}, which the tested commit ${ctx.second} does not contain; the push run of ${ctx.third} tests it and publishes it\n`,
    stderr: '',
  });
});

test('it writes a release that names an untested commit to the job summary', async () => {
  const ctx = await setupTest();

  await ctx.runScript(ctx.second, { sha: ctx.third, tag_name: 'v2.0.0' });

  const summary = await ctx.readSummary();

  expect(summary).toBe(
    `v2.0.0 names ${ctx.third}, which the tested commit ${ctx.second} does not contain; the push run of ${ctx.third} tests it and publishes it\n`,
  );
});

test('it passes when release-please created no release', async () => {
  const ctx = await setupTest();
  const result = await ctx.runScript(ctx.third, { releases_created: 'false', prs_created: 'true' });

  expect(result).toStrictEqual({ exitCode: 0, stdout: '', stderr: '' });
});
