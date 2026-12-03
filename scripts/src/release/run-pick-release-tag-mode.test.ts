import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGitRepo, readGitEnv } from '@zgeoff/testing/git';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { buildCommandStub } from '../test-utils/build-command-stub.ts';
import { runPickReleaseTagMode } from './run-pick-release-tag-mode.ts';

// Builds a clone of three commits, and a stand-in for gh.
async function setupTest() {
  const repo = await createGitRepo(readGitEnv(import.meta.dir), [
    { message: 'first', files: { 'a.txt': 'a' } },
    { message: 'second', files: { 'b.txt': 'b' } },
    { message: 'third', files: { 'c.txt': 'c' } },
  ]);

  const [first = '', second = '', third = ''] = repo.commits;
  const outputPath = join(repo.path, 'output');
  const summaryPath = join(repo.path, 'summary');
  const commands = buildCommandStub({ program: 'git', runCommand });
  const output: string[] = [];

  const answerList = (label: string, prs: readonly unknown[]) => {
    commands.answer(
      [
        'gh',
        'pr',
        'list',
        '--repo',
        'zgeoff/tools',
        '--state',
        'merged',
        '--label',
        label,
        '--json',
        'number,mergeCommit,mergedAt',
      ],
      { exitCode: 0, stdout: JSON.stringify(prs), stderr: '' },
    );
  };

  const runStep = (sha: string, extraEnv: Readonly<Record<string, string>> = {}) =>
    runPickReleaseTagMode({
      cwd: repo.path,
      env: {
        GITHUB_REPOSITORY: 'zgeoff/tools',
        GITHUB_SHA: sha,
        GITHUB_OUTPUT: outputPath,
        GITHUB_STEP_SUMMARY: summaryPath,
        ...extraEnv,
      },
      runCommand: commands.runCommand,
      fileSystem: nodeFileSystem,
      writeOutput: (text) => {
        output.push(text);
      },
    });

  await writeFile(outputPath, '');

  return {
    first,
    second,
    third,
    output,
    answerList,
    runStep,
    writeConfig: (config: unknown) =>
      writeFile(join(repo.path, 'release-please-config.json'), JSON.stringify(config)),
    readOutputFile: () => readFile(outputPath, 'utf8'),
    readSummary: () => readFile(summaryPath, 'utf8'),
  };
}

test('it skips the tag when no merged release PR waits for one', async () => {
  const ctx = await setupTest();

  ctx.answerList('autorelease: pending', []);

  const exitCode = await ctx.runStep(ctx.third);
  const outputFile = await ctx.readOutputFile();

  expect(exitCode).toBe(0);

  expect({ outputFile, output: ctx.output }).toStrictEqual({
    outputFile: 'skip-github-release=true\n',
    output: ['no merged release PR waits for a tag\n'],
  });
});

test('it allows the tag when the release PR merged at the tested commit', async () => {
  const ctx = await setupTest();

  ctx.answerList('autorelease: pending', [
    { number: 7, mergeCommit: { oid: ctx.third }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  await ctx.runStep(ctx.third);

  const outputFile = await ctx.readOutputFile();

  expect(outputFile).toBe('skip-github-release=false\n');
});

test('it allows the tag when the release PR merged before the tested commit', async () => {
  const ctx = await setupTest();

  ctx.answerList('autorelease: pending', [
    { number: 7, mergeCommit: { oid: ctx.first }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  await ctx.runStep(ctx.third);

  const outputFile = await ctx.readOutputFile();

  expect(outputFile).toBe('skip-github-release=false\n');
});

test('it skips the tag when the newest release PR merged after the tested commit', async () => {
  const ctx = await setupTest();

  ctx.answerList('autorelease: pending', [
    { number: 8, mergeCommit: { oid: ctx.third }, mergedAt: '2026-01-03T00:00:00Z' },
    { number: 7, mergeCommit: { oid: ctx.first }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  await ctx.runStep(ctx.second);

  const outputFile = await ctx.readOutputFile();

  expect(outputFile).toBe('skip-github-release=true\n');
});

test('it skips the tag when the merge commit is missing from the clone', async () => {
  const ctx = await setupTest();

  ctx.answerList('autorelease: pending', [
    { number: 7, mergeCommit: { oid: 'a'.repeat(40) }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  await ctx.runStep(ctx.third);

  const outputFile = await ctx.readOutputFile();

  expect(outputFile).toBe('skip-github-release=true\n');
});

test('it looks for the pending label that the release-please config sets', async () => {
  const ctx = await setupTest();

  await ctx.writeConfig({ label: 'release: pending', packages: { '.': {} } });

  ctx.answerList('release: pending', [
    { number: 7, mergeCommit: { oid: ctx.second }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  await ctx.runStep(ctx.third);

  const outputFile = await ctx.readOutputFile();

  expect(outputFile).toBe('skip-github-release=false\n');
});

test('it writes the decision to the job summary', async () => {
  const ctx = await setupTest();

  ctx.answerList('autorelease: pending', []);

  await ctx.runStep(ctx.third);

  const summary = await ctx.readSummary();

  expect(summary).toBe('no merged release PR waits for a tag\n');
});

test('it fails when the step has no commit', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.runStep('');

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: ['::error::the tag decision needs GITHUB_REPOSITORY, GITHUB_SHA and GITHUB_OUTPUT\n'],
  });
});
