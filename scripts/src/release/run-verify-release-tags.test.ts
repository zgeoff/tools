import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGitRepo, readGitEnv } from '@zgeoff/testing/git';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { runVerifyReleaseTags } from './run-verify-release-tags.ts';

// Builds a clone of three commits.
async function setupTest() {
  const repo = await createGitRepo(readGitEnv(import.meta.dir), [
    { message: 'first', files: { 'a.txt': 'a' } },
    { message: 'second', files: { 'b.txt': 'b' } },
    { message: 'third', files: { 'c.txt': 'c' } },
  ]);

  const [first = '', second = '', third = ''] = repo.commits;
  const summaryPath = join(repo.path, 'summary');
  const output: string[] = [];

  const runStep = (sha: string, outputs: Readonly<Record<string, string>>) =>
    runVerifyReleaseTags({
      cwd: repo.path,
      env: {
        GITHUB_SHA: sha,
        RELEASE_OUTPUTS: JSON.stringify(outputs),
        GITHUB_STEP_SUMMARY: summaryPath,
      },
      runCommand,
      fileSystem: nodeFileSystem,
      writeOutput: (text) => {
        output.push(text);
      },
    });

  await writeFile(summaryPath, '');

  return {
    first,
    second,
    third,
    output,
    runStep,
    readSummary: () => readFile(summaryPath, 'utf8'),
  };
}

test('it passes a release that names an ancestor of the tested commit', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.runStep(ctx.third, {
    releases_created: 'true',
    'packages/std--sha': ctx.first,
    'packages/std--tag_name': 'std-v1.0.0',
  });

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 0,
    output: [`std-v1.0.0 names ${ctx.first}, which the tested commit ${ctx.third} contains\n`],
  });
});

test('it passes a release that names the tested commit', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.runStep(ctx.second, { sha: ctx.second, tag_name: 'v2.0.0' });

  expect(exitCode).toBe(0);
});

test('it fails a release that names a commit newer than the tested one', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.runStep(ctx.second, {
    'packages/std--sha': ctx.first,
    'packages/std--tag_name': 'std-v1.0.0',
    'packages/chex--sha': ctx.third,
    'packages/chex--tag_name': 'chex-v2.0.0',
  });

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: [
      `std-v1.0.0 names ${ctx.first}, which the tested commit ${ctx.second} contains\n`,
      `::error::chex-v2.0.0 names ${ctx.third}, which the tested commit ${ctx.second} does not contain; the push run of ${ctx.third} tests it and publishes it\n`,
    ],
  });
});

test('it writes a release that names an untested commit to the job summary', async () => {
  const ctx = await setupTest();

  await ctx.runStep(ctx.second, { sha: ctx.third, tag_name: 'v2.0.0' });

  const summary = await ctx.readSummary();

  expect(summary).toBe(
    `v2.0.0 names ${ctx.third}, which the tested commit ${ctx.second} does not contain; the push run of ${ctx.third} tests it and publishes it\n`,
  );
});

test('it passes when release-please created no release', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.runStep(ctx.third, { releases_created: 'false', prs_created: 'true' });

  expect({ exitCode, output: ctx.output }).toStrictEqual({ exitCode: 0, output: [] });
});

test('it fails when the release outputs are no JSON', async () => {
  const ctx = await setupTest();

  const exitCode = await runVerifyReleaseTags({
    cwd: '.',
    env: { GITHUB_SHA: ctx.third, RELEASE_OUTPUTS: 'oops' },
    runCommand,
    fileSystem: nodeFileSystem,
    writeOutput: (text) => {
      ctx.output.push(text);
    },
  });

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: ['::error::the tag check needs GITHUB_SHA and the RELEASE_OUTPUTS JSON\n'],
  });
});
