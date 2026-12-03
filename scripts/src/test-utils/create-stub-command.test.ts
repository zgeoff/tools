import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { runCommand } from '../ci/run-command.ts';
import { createStubCommand } from './create-stub-command.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-create-stub-command-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it prints the first answer that the call matches, and records the call', async () => {
  const ctx = await setupTest();

  const stub = await createStubCommand(ctx.directory, 'tool', [
    { contains: 'alpha', stdout: 'first\n' },
    { contains: 'beta', stdout: 'second\n' },
  ]);

  const result = await runCommand([join(ctx.directory, 'tool'), 'x', 'beta'], {
    cwd: ctx.directory,
    env: { PATH: process.env['PATH'] },
  });

  expect({ stdout: result.stdout, calls: await stub.readCalls() }).toStrictEqual({
    stdout: 'second\n',
    calls: ['x beta'],
  });
});

test('it prints nothing for a call that matches no answer', async () => {
  const ctx = await setupTest();

  await createStubCommand(ctx.directory, 'tool', [{ contains: 'alpha', stdout: 'first\n' }]);

  const result = await runCommand([join(ctx.directory, 'tool'), 'other'], {
    cwd: ctx.directory,
    env: { PATH: process.env['PATH'] },
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: '', stderr: '' });
});
