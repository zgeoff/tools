import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { createStubGH } from '../test-utils/create-stub-gh.ts';
import { runBashScript } from '../test-utils/run-bash-script.ts';

// Builds a clone with a main of three commits, and a side commit that main does not hold.
async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-pick-release-tag-mode-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const gh = await createStubGH(directory);

  const repo = join(directory, 'repo');

  await $`git init -q -b main ${repo}`.quiet();

  const commit = async (message: string) => {
    await $`git -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m ${message}`
      .cwd(repo)
      .quiet();

    const revision = await $`git rev-parse HEAD`.cwd(repo).quiet();

    return revision.stdout.toString().trim();
  };

  const first = await commit('first');
  const second = await commit('second');
  const third = await commit('third');

  const outputPath = join(directory, 'output');

  await writeFile(outputPath, '');

  const runScript = (sha: string) =>
    runBashScript({
      script: fileURLToPath(new URL('pick-release-tag-mode.sh', import.meta.url)),
      args: ['zgeoff/tools', sha],
      stubDirectory: directory,
      env: { GITHUB_OUTPUT: outputPath },
      cwd: repo,
    });

  return {
    first,
    second,
    third,
    runScript,
    writePRs: (prs: readonly unknown[]) => gh.writeResponses('prs', [prs]),
    readOutput: () => readFile(outputPath, 'utf8'),
  };
}

test('it skips the tag when no merged release PR waits for one', async () => {
  const ctx = await setupTest();
  const result = await ctx.runScript(ctx.third);
  const output = await ctx.readOutput();

  expect({ result, output }).toStrictEqual({
    result: { exitCode: 0, stdout: 'no merged release PR waits for a tag\n', stderr: '' },
    output: 'skip-github-release=true\n',
  });
});

test('it allows the tag when the release PR merged at the tested commit', async () => {
  const ctx = await setupTest();

  await ctx.writePRs([
    { number: 7, mergeCommit: { oid: ctx.third }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  const result = await ctx.runScript(ctx.third);

  expect(result.exitCode).toBe(0);

  const output = await ctx.readOutput();

  expect(output).toBe('skip-github-release=false\n');
});

test('it allows the tag when the release PR merged before the tested commit', async () => {
  const ctx = await setupTest();

  await ctx.writePRs([
    { number: 7, mergeCommit: { oid: ctx.first }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  const result = await ctx.runScript(ctx.third);

  expect(result.stdout).toBe(
    `release PR #7 merged at ${ctx.first}, before the tested commit ${ctx.third}; this run tags ${ctx.first} and the package holds ${ctx.third}\n`,
  );

  const output = await ctx.readOutput();

  expect(output).toBe('skip-github-release=false\n');
});

test('it skips the tag when the release PR merged after the tested commit', async () => {
  const ctx = await setupTest();

  await ctx.writePRs([
    { number: 7, mergeCommit: { oid: ctx.third }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  const result = await ctx.runScript(ctx.second);

  expect(result.exitCode).toBe(0);

  const output = await ctx.readOutput();

  expect(output).toBe('skip-github-release=true\n');
});

test('it skips the tag when the newest release PR merged after the tested commit', async () => {
  const ctx = await setupTest();

  await ctx.writePRs([
    { number: 8, mergeCommit: { oid: ctx.third }, mergedAt: '2026-01-03T00:00:00Z' },
    { number: 7, mergeCommit: { oid: ctx.first }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  await ctx.runScript(ctx.second);

  const output = await ctx.readOutput();

  expect(output).toBe('skip-github-release=true\n');
});

test('it skips the tag when the merge commit is missing from the clone', async () => {
  const ctx = await setupTest();

  await ctx.writePRs([
    {
      number: 7,
      mergeCommit: { oid: 'a'.repeat(40) },
      mergedAt: '2026-01-02T00:00:00Z',
    },
  ]);

  await ctx.runScript(ctx.third);

  const output = await ctx.readOutput();

  expect(output).toBe('skip-github-release=true\n');
});

test('it fails with usage when it gets no commit', async () => {
  const result = await runBashScript({
    script: fileURLToPath(new URL('pick-release-tag-mode.sh', import.meta.url)),
    args: ['zgeoff/tools'],
    stubDirectory: '/nonexistent',
    env: {},
  });

  expect(result).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: 'usage: pick-release-tag-mode.sh <owner/repo> <sha>\n',
  });
});
