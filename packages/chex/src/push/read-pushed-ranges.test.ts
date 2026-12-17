import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readGitEnv } from '@zgeoff/testing/git';
import { $ } from 'bun';
import { readRangeCommits } from '../commits/read-range-commits.ts';
import { runProgram } from '../program/run-program.ts';
import { readPushedRanges } from './read-pushed-ranges.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-pushed-ranges-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);

  await $`git init --quiet --initial-branch=main`.cwd(directory).env(env);

  return { directory, env };
}

test('it returns the range from the branch base to HEAD outside a push', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/main HEAD`.cwd(ctx.directory).env(ctx.env);

  const base = await $`git rev-parse HEAD`.cwd(ctx.directory).env(ctx.env).text();

  await $`git commit --quiet --allow-empty -m ${'feat: add the greeting'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs: null,
  });

  expect(ranges).toStrictEqual([[`${base.trim()}..HEAD`]]);
});

test('it leaves out the default branch from the range of a ref that the push creates', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/main HEAD`.cwd(ctx.directory).env(ctx.env);

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs: `refs/heads/greeting 1111111111111111111111111111111111111111 refs/heads/greeting 0000000000000000000000000000000000000000\n`,
  });

  expect(ranges).toStrictEqual([
    ['1111111111111111111111111111111111111111', '^origin/main', '--not', '--remotes=origin'],
  ]);
});

test('it leaves out the branch that origin/HEAD names', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/trunk HEAD`.cwd(ctx.directory).env(ctx.env);

  await $`git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/trunk`
    .cwd(ctx.directory)
    .env(ctx.env);

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs: `refs/heads/greeting 1111111111111111111111111111111111111111 refs/heads/greeting 0000000000000000000000000000000000000000\n`,
  });

  expect(ranges).toStrictEqual([
    ['1111111111111111111111111111111111111111', '^origin/trunk', '--not', '--remotes=origin'],
  ]);
});

test('it leaves out the remote commit from the range of a ref that the push updates', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/main HEAD`.cwd(ctx.directory).env(ctx.env);

  await $`git commit --quiet --allow-empty -m ${'feat: add the greeting'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  const remoteText = await $`git rev-parse HEAD`.cwd(ctx.directory).env(ctx.env).text();

  const remote = remoteText.trim();

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs: `refs/heads/greeting 1111111111111111111111111111111111111111 refs/heads/greeting ${remote}\n`,
  });

  expect(ranges).toStrictEqual([
    [
      '1111111111111111111111111111111111111111',
      '^origin/main',
      `^${remote}`,
      '--not',
      '--remotes=origin',
    ],
  ]);
});

test('it keeps the remote commit out of the range when this clone lacks it', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/main HEAD`.cwd(ctx.directory).env(ctx.env);

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs:
      'refs/heads/greeting 1111111111111111111111111111111111111111 refs/heads/greeting 2222222222222222222222222222222222222222\n',
  });

  expect(ranges).toStrictEqual([
    ['1111111111111111111111111111111111111111', '^origin/main', '--not', '--remotes=origin'],
  ]);
});

test('it checks only its own commits on a new branch cut from a branch on origin other than the default', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/main HEAD`.cwd(ctx.directory).env(ctx.env);

  await $`git commit --quiet --allow-empty -m ${'feat: start the next garden on the long-lived branch'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  await $`git update-ref refs/remotes/origin/next HEAD`.cwd(ctx.directory).env(ctx.env);

  await $`git commit --quiet --allow-empty -m ${'feat: water the beds'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  const localText = await $`git rev-parse HEAD`.cwd(ctx.directory).env(ctx.env).text();

  const local = localText.trim();

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs: `refs/heads/beds ${local} refs/heads/beds 0000000000000000000000000000000000000000\n`,
  });

  expect(readRangeCommits({ cwd: ctx.directory, env: ctx.env, runProgram }, ranges)).toStrictEqual([
    local,
  ]);
});

test('it returns no range for a push that only deletes refs', async () => {
  const ctx = await setupTest();

  const ranges = readPushedRanges({
    cwd: ctx.directory,
    env: ctx.env,
    runProgram,
    pushedRefs: `(delete) 0000000000000000000000000000000000000000 refs/heads/farewell 3333333333333333333333333333333333333333\n`,
  });

  expect(ranges).toStrictEqual([]);
});

test('it throws when the clone holds no default branch of origin', async () => {
  const ctx = await setupTest();

  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`
    .cwd(ctx.directory)
    .env(ctx.env);

  expect(() =>
    readPushedRanges({
      cwd: ctx.directory,
      env: ctx.env,
      runProgram,
      pushedRefs: `refs/heads/greeting 1111111111111111111111111111111111111111 refs/heads/greeting 0000000000000000000000000000000000000000\n`,
    }),
  ).toThrow(
    "cannot find origin's default branch: origin/main is not a commit (is the remote fetched?)",
  );
});
