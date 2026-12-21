import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { createCommitlintMemo } from './create-commitlint-memo.ts';

function setupTest() {
  const directory = createTempDir('create-commitlint-memo').path;

  return { directory, bin: join(directory, 'bin'), runProgram: createCommitlintMemo() };
}

test('it runs commitlint once for a repeated message and answers the repeat with the same result', () => {
  const ctx = setupTest();

  const commitlint = createStubBin(ctx.bin, 'commitlint', {
    answers: [
      { args: ['--color=false'], exitCode: 1, stdout: '✖   type may not be empty [type-empty]\n' },
    ],
    recordStdin: true,
  });

  const options = { cwd: ctx.directory, env: {}, stdin: 'add a retry' };
  const first = ctx.runProgram([commitlint.path, '--color=false'], options);
  const second = ctx.runProgram([commitlint.path, '--color=false'], options);

  expect({ first, second, calls: commitlint.readCalls().length }).toStrictEqual({
    first: { exitCode: 1, stdout: '✖   type may not be empty [type-empty]\n', stderr: '' },
    second: { exitCode: 1, stdout: '✖   type may not be empty [type-empty]\n', stderr: '' },
    calls: 1,
  });
});

test('it runs commitlint again for another message', () => {
  const ctx = setupTest();
  const commitlint = createStubBin(ctx.bin, 'commitlint', { recordStdin: true });

  ctx.runProgram([commitlint.path], { cwd: ctx.directory, env: {}, stdin: 'feat: add a retry' });
  ctx.runProgram([commitlint.path], { cwd: ctx.directory, env: {}, stdin: 'fix: drop a retry' });

  expect(commitlint.readCalls().map((call) => call.stdin)).toStrictEqual([
    'feat: add a retry',
    'fix: drop a retry',
  ]);
});

test('it runs any other program on every call', () => {
  const ctx = setupTest();
  const git = createStubBin(ctx.bin, 'git');

  ctx.runProgram([git.path, 'status'], { cwd: ctx.directory, env: {} });
  ctx.runProgram([git.path, 'status'], { cwd: ctx.directory, env: {} });

  expect(git.readCalls()).toHaveLength(2);
});

test('it runs commitlint again when a NODE_ variable differs', () => {
  const ctx = setupTest();
  const commitlint = createStubBin(ctx.bin, 'commitlint');

  ctx.runProgram([commitlint.path], { cwd: ctx.directory, env: {}, stdin: 'feat: add a retry' });

  ctx.runProgram([commitlint.path], {
    cwd: ctx.directory,
    env: { NODE_OPTIONS: '--max-old-space-size=64' },
    stdin: 'feat: add a retry',
  });

  expect(commitlint.readCalls()).toHaveLength(2);
});

test('it runs commitlint again after a run that exited above 1', () => {
  const ctx = setupTest();

  const commitlint = createStubBin(ctx.bin, 'commitlint', {
    answers: [{ args: [], exitCode: 9, stderr: 'commitlint: no rules\n' }],
  });

  const options = { cwd: ctx.directory, env: {}, stdin: 'feat: add a retry' };

  ctx.runProgram([commitlint.path], options);
  ctx.runProgram([commitlint.path], options);

  expect(commitlint.readCalls()).toHaveLength(2);
});

test('it runs commitlint again after an exit of 1 with no problem line', () => {
  const ctx = setupTest();

  const commitlint = createStubBin(ctx.bin, 'commitlint', {
    answers: [{ args: [], exitCode: 1, stderr: 'node: cannot load the preload\n' }],
  });

  const options = { cwd: ctx.directory, env: {}, stdin: 'feat: add a retry' };

  ctx.runProgram([commitlint.path], options);
  ctx.runProgram([commitlint.path], options);

  expect(commitlint.readCalls()).toHaveLength(2);
});

test('it runs commitlint again from another folder when a NODE_ variable is set', () => {
  const ctx = setupTest();
  const commitlint = createStubBin(ctx.bin, 'commitlint');
  const env = { NODE_OPTIONS: '--require ./preload.cjs' };

  ctx.runProgram([commitlint.path], { cwd: ctx.directory, env, stdin: 'feat: add a retry' });
  ctx.runProgram([commitlint.path], { cwd: ctx.bin, env, stdin: 'feat: add a retry' });

  expect(commitlint.readCalls()).toHaveLength(2);
});
