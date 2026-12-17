import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { makeStubPullRequestRunner } from './make-stub-pull-request-runner.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-make-stub-pull-request-runner-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const state = join(directory, 'pulls.json');

  await writeFile(state, '[]\n');

  const readPullRequests = async (): Promise<unknown> => {
    const text = await readFile(state, 'utf8');

    return JSON.parse(text);
  };

  return { directory, runner: makeStubPullRequestRunner(state), readPullRequests };
}

test('it answers a gh call from the state file', async () => {
  const ctx = await setupTest();

  const created = await ctx.runner(
    ['gh', 'pr', 'create', '--base', 'main', '--head', 'sync', '--title', 'one', '--body', 'two'],
    { cwd: ctx.directory, env: {} },
  );

  const pulls = await ctx.readPullRequests();

  expect(created).toStrictEqual({
    exitCode: 0,
    stdout: 'https://github.com/example/repo/pull/1\n',
    stderr: '',
  });

  expect(pulls).toStrictEqual([
    { number: 1, base: 'main', head: 'sync', title: 'one', body: 'two', state: 'open' },
  ]);
});

test('it answers a gh call with the refusal that the call env holds', async () => {
  const ctx = await setupTest();

  await ctx.runner(
    ['gh', 'pr', 'create', '--base', 'main', '--head', 'sync', '--title', 'one', '--body', 'two'],
    { cwd: ctx.directory, env: {} },
  );

  const refused = await ctx.runner(
    [
      'gh',
      'api',
      'graphql',
      '-f',
      'query=mutation { enablePullRequestAutoMerge }',
      '-f',
      'pullRequestID=PR_1',
    ],
    { cwd: ctx.directory, env: { STUB_GH_AUTO_MERGE_REFUSAL: 'Auto merge is not allowed' } },
  );

  expect(refused).toStrictEqual({ exitCode: 1, stdout: '', stderr: 'Auto merge is not allowed\n' });
});

test('it runs a command that is not gh for real', async () => {
  const ctx = await setupTest();
  const result = await ctx.runner(['echo', 'hello'], { cwd: ctx.directory, env: {} });

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'hello\n', stderr: '' });
});

test('it returns a failed result, as the gh process would exit, when a jq filter is invalid', async () => {
  const ctx = await setupTest();

  const result = await ctx.runner(
    ['gh', 'pr', 'list', '--head', 'sync', '--state', 'open', '--json', 'number', '--jq', '['],
    { cwd: ctx.directory, env: {} },
  );

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: expect.stringContaining('stub gh:'),
  });
});

test('it returns a failed result when the state file holds no JSON', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'pulls.json'), 'not json');

  const result = await ctx.runner(
    ['gh', 'pr', 'list', '--head', 'sync', '--state', 'open', '--json', 'number', '--jq', '.'],
    { cwd: ctx.directory, env: {} },
  );

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: expect.stringContaining('stub gh:'),
  });
});
