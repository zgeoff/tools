import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStubBin } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readGitEnv } from '@zgeoff/testing/git';
import { $ } from 'bun';
import { runHookedPush } from './run-hooked-push.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('run-hooked-push-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);
  const repo = join(directory, 'repo');
  const origin = join(directory, 'origin.git');

  await $`git init --quiet --bare --initial-branch=main ${origin}`.env({ ...env });
  await $`git init --quiet --initial-branch=main ${repo}`.env({ ...env });
  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`.cwd(repo).env({ ...env });
  await $`git remote add origin ${origin}`.cwd(repo).env({ ...env });

  return { repo, env };
}

test('it pushes the ref and returns the hook output with no failed job', async () => {
  const ctx = await setupTest();

  createStubBin(join(ctx.repo, '.git/hooks'), 'pre-push', {
    script: '#!/bin/sh\necho "✔️ lint"\n',
  });

  const push = await runHookedPush(ctx.repo, 'main', ctx.env);

  expect({ exitCode: push.exitCode, failedJobs: push.failedJobs }).toStrictEqual({
    exitCode: 0,
    failedJobs: [],
  });

  expect(push.output).toInclude('✔️ lint');
});

test('it fails the push and names each job the hook marks as failed', async () => {
  const ctx = await setupTest();

  createStubBin(join(ctx.repo, '.git/hooks'), 'pre-push', {
    script:
      '#!/bin/sh\necho "✗ 1 failed · 0 passed · 0 skipped · 0.40s"\necho "  ✗ commits  · 400ms"\nexit 1\n',
  });

  const push = await runHookedPush(ctx.repo, 'main', ctx.env);

  expect({ exitCode: push.exitCode, failedJobs: push.failedJobs }).toStrictEqual({
    exitCode: 1,
    failedJobs: ['commits'],
  });
});
