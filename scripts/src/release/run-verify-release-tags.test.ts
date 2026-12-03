import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGitRepo, readGitEnv } from '@zgeoff/testing/git';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { buildCommandStub } from '../test-utils/build-command-stub.ts';
import { runVerifyReleaseTags } from './run-verify-release-tags.ts';

// Builds a clone of three commits, and a stand-in for gh.
async function setupTest() {
  const repo = await createGitRepo(readGitEnv(import.meta.dir), [
    { message: 'first', files: { 'a.txt': 'a' } },
    { message: 'second', files: { 'b.txt': 'b' } },
    { message: 'third', files: { 'c.txt': 'c' } },
  ]);

  const [first = '', second = '', third = ''] = repo.commits;
  const summaryPath = join(repo.path, 'summary');
  const commands = buildCommandStub({ program: 'git', runCommand });
  const output: string[] = [];

  // Answers the three gh calls that take a tag back, for a release PR numbered 7.
  const answerTakeBack = (tag: string, commit: string, pendingLabel = 'autorelease: pending') => {
    commands.answer(
      ['gh', 'release', 'delete', tag, '--repo', 'zgeoff/tools', '--cleanup-tag', '--yes'],
      { exitCode: 0, stdout: '', stderr: '' },
    );

    commands.answer(
      ['gh', 'api', `repos/zgeoff/tools/commits/${commit}/pulls`, '--jq', '.[].number'],
      { exitCode: 0, stdout: '7\n', stderr: '' },
    );

    commands.answer(
      [
        'gh',
        'pr',
        'edit',
        '7',
        '--repo',
        'zgeoff/tools',
        '--remove-label',
        'autorelease: tagged',
        '--add-label',
        pendingLabel,
      ],
      { exitCode: 0, stdout: '', stderr: '' },
    );
  };

  const runStep = (sha: string, outputs: Readonly<Record<string, string>>) =>
    runVerifyReleaseTags({
      cwd: repo.path,
      env: {
        GITHUB_REPOSITORY: 'zgeoff/tools',
        GITHUB_SHA: sha,
        RELEASE_OUTPUTS: JSON.stringify(outputs),
        GITHUB_STEP_SUMMARY: summaryPath,
      },
      runCommand: commands.runCommand,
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
    commands,
    answerTakeBack,
    runStep,
    writeConfig: (config: unknown) =>
      writeFile(join(repo.path, 'release-please-config.json'), JSON.stringify(config)),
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

  ctx.answerTakeBack('chex-v2.0.0', ctx.third);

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
      `::error::chex-v2.0.0 names ${ctx.third}, which the tested commit ${ctx.second} does not contain; this run deleted the tag, and the push run of ${ctx.third} tests it and tags it again\n`,
    ],
  });
});

test('it writes a release that names an untested commit to the job summary', async () => {
  const ctx = await setupTest();

  ctx.answerTakeBack('v2.0.0', ctx.third);

  await ctx.runStep(ctx.second, { sha: ctx.third, tag_name: 'v2.0.0' });

  const summary = await ctx.readSummary();

  expect(summary).toBe(
    `v2.0.0 names ${ctx.third}, which the tested commit ${ctx.second} does not contain; this run deleted the tag, and the push run of ${ctx.third} tests it and tags it again\n`,
  );
});

test('it deletes the release of an untested tag and marks its release PR pending again', async () => {
  const ctx = await setupTest();

  ctx.answerTakeBack('v2.0.0', ctx.third, 'release: pending');

  await ctx.writeConfig({ label: 'release: pending', packages: {} });
  await ctx.runStep(ctx.second, { sha: ctx.third, tag_name: 'v2.0.0' });

  expect(ctx.commands.calls.filter(([program]) => program === 'gh')).toStrictEqual([
    ['gh', 'release', 'delete', 'v2.0.0', '--repo', 'zgeoff/tools', '--cleanup-tag', '--yes'],
    ['gh', 'api', `repos/zgeoff/tools/commits/${ctx.third}/pulls`, '--jq', '.[].number'],
    [
      'gh',
      'pr',
      'edit',
      '7',
      '--repo',
      'zgeoff/tools',
      '--remove-label',
      'autorelease: tagged',
      '--add-label',
      'release: pending',
    ],
  ]);
});

test('it takes nothing back from a release that the tested commit contains', async () => {
  const ctx = await setupTest();

  await ctx.runStep(ctx.third, { sha: ctx.first, tag_name: 'v1.0.0' });

  expect(ctx.commands.calls.filter(([program]) => program === 'gh')).toStrictEqual([]);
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
    env: { GITHUB_REPOSITORY: 'zgeoff/tools', GITHUB_SHA: ctx.third, RELEASE_OUTPUTS: 'oops' },
    runCommand,
    fileSystem: nodeFileSystem,
    writeOutput: (text) => {
      ctx.output.push(text);
    },
  });

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: [
      '::error::the tag check needs GITHUB_SHA, GITHUB_REPOSITORY and the RELEASE_OUTPUTS JSON\n',
    ],
  });
});
