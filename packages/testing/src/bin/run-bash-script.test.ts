import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { updateEnv } from '../core/update-env.ts';
import { waitFor } from '../core/wait-for.ts';
import { createTempDir } from '../fs/create-temp-dir.ts';
import { createStubBin } from './create-stub-bin.ts';
import { readStubCalls } from './read-stub-calls.ts';
import { runBashScript } from './run-bash-script.ts';

async function setupTest() {
  const temp = createTempDir('run-bash-script-');
  const stubDirectory = join(temp.path, 'bin');
  const script = join(temp.path, 'script.sh');

  await mkdir(stubDirectory);

  return { tempDirectory: temp.path, stubDirectory, script };
}

test('it passes the arguments to the script and returns its stdout', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'echo "$1|$2"\n');

  const result = await runBashScript({
    ...ctx,
    args: ['kettle', 'two words'],
    commands: [],
    env: {},
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'kettle|two words\n', stderr: '' });
});

test('it gives the script the stdin the caller names', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'cat\n');

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['cat'],
    env: {},
    stdin: 'two words\n',
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'two words\n', stderr: '' });
});

test('it returns the exit code and stderr of a failed script without throwing', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'echo "no kettle" >&2\nexit 3\n');

  const result = await runBashScript({ ...ctx, args: [], commands: [], env: {} });

  expect(result).toStrictEqual({ exitCode: 3, stdout: '', stderr: 'no kettle\n' });
});

test("it gives the script the caller's env and nothing of the test process's", async () => {
  const ctx = await setupTest();

  updateEnv('KETTLE_SECRET', 'from-the-test-process');

  await writeFile(ctx.script, 'env | sort\n');

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['env', 'sort'],
    env: { KETTLE_STATE: 'boiled' },
  });

  // bash itself sets PWD, SHLVL and _
  expect(result.stdout.replaceAll(/^_=.*$/gmu, '_=')).toBe(
    [
      `HOME=${ctx.tempDirectory}/home`,
      'KETTLE_STATE=boiled',
      `PATH=${ctx.stubDirectory}`,
      `PWD=${ctx.tempDirectory}`,
      'SHLVL=1',
      `TMPDIR=${ctx.tempDirectory}/tmp`,
      '_=',
      '',
    ].join('\n'),
  );
});

test("it keeps its own PATH, HOME and TMPDIR over the caller's", async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'echo "$PATH $HOME $TMPDIR"\n');

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: [],
    env: { PATH: '/usr/bin', HOME: '/root', TMPDIR: '/tmp' },
  });

  expect(result.stdout).toBe(
    `${ctx.stubDirectory} ${ctx.tempDirectory}/home ${ctx.tempDirectory}/tmp\n`,
  );
});

test('it runs a real command that the test names', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'echo kettle | cat\n');

  const result = await runBashScript({ ...ctx, args: [], commands: ['cat'], env: {} });

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'kettle\n', stderr: '' });
});

test('it fails a command that the test neither names nor stands in for', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'cat /etc/hostname\n');

  const result = await runBashScript({ ...ctx, args: [], commands: [], env: {} });

  expect(result).toStrictEqual({
    exitCode: 127,
    stdout: '',
    stderr: `${ctx.script}: line 1: cat: command not found\n`,
  });
});

test('it unlinks a command that only an earlier call named', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'cat /dev/null\n');
  await runBashScript({ ...ctx, args: [], commands: ['cat'], env: {} });

  const result = await runBashScript({ ...ctx, args: [], commands: [], env: {} });

  expect(result).toStrictEqual({
    exitCode: 127,
    stdout: '',
    stderr: `${ctx.script}: line 1: cat: command not found\n`,
  });
});

test.each(['ssh', 'scp', 'sftp', 'rsync', 'tailscale'])(
  'it answers %s with a stand-in that logs the call and exits 97',
  async (tool) => {
    const ctx = await setupTest();

    // the call runs only once the name resolves to the stand-in, so a broken guard runs no real tool
    await writeFile(
      ctx.script,
      '[ "$(command -v "$1")" = "$PATH/$1" ] && [ ! -L "$PATH/$1" ] || exit 1\n"$1" kettle\n',
    );

    const result = await runBashScript({ ...ctx, args: [tool], commands: [], env: {} });

    expect(result).toStrictEqual({
      exitCode: 97,
      stdout: '',
      stderr: `unexpected: ${tool} kettle\n`,
    });

    expect(readStubCalls(ctx.stubDirectory)).toStrictEqual([
      { name: tool, argv: ['kettle'], cwd: ctx.tempDirectory, env: {}, stdin: '' },
    ]);
  },
);

test("it keeps a test's own stand-in for a remote tool", async () => {
  const ctx = await setupTest();

  createStubBin(ctx.stubDirectory, 'ssh', { answers: [{ args: [], stdout: 'stub ssh\n' }] });

  await writeFile(
    ctx.script,
    '[ "$(command -v ssh)" = "$PATH/ssh" ] && [ ! -L "$PATH/ssh" ] || exit 1\nssh kettle\n',
  );

  const result = await runBashScript({ ...ctx, args: [], commands: [], env: {} });

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'stub ssh\n', stderr: '' });
});

test("it keeps a test's own stand-in for a command it also names", async () => {
  const ctx = await setupTest();

  createStubBin(ctx.stubDirectory, 'cat', { answers: [{ args: [], stdout: 'stub cat\n' }] });

  await writeFile(ctx.script, 'cat\n');

  const result = await runBashScript({ ...ctx, args: [], commands: ['cat'], env: {} });

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'stub cat\n', stderr: '' });
});

test.each(['ssh', 'scp', 'sftp', 'rsync', 'tailscale'])(
  'it refuses to link the real %s',
  async (tool) => {
    const ctx = await setupTest();

    await expect(runBashScript({ ...ctx, args: [], commands: [tool], env: {} })).rejects.toThrow(
      `never links ${tool}`,
    );
  },
);

test('it refuses to link a command named by its path', async () => {
  const ctx = await setupTest();

  await expect(
    runBashScript({ ...ctx, args: [], commands: ['/usr/bin/ssh'], env: {} }),
  ).rejects.toThrow('never links /usr/bin/ssh');
});

test('it refuses a stub folder whose remote tool is a link', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.tempDirectory, 'elsewhere'), '');
  await symlink(join(ctx.tempDirectory, 'elsewhere'), join(ctx.stubDirectory, 'ssh'));

  await expect(runBashScript({ ...ctx, args: [], commands: [], env: {} })).rejects.toThrow(
    'is no stand-in',
  );
});

test('it kills a script that still runs when the test ends', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.script, 'echo ready > "$1"\nsleep 60\n');

  const readyFile = join(ctx.tempDirectory, 'ready');
  const run = runBashScript({ ...ctx, args: [readyFile], commands: ['sleep'], env: {} });

  await waitFor(async () => {
    const ready = await Bun.file(readyFile).text();

    expect(ready).toBe('ready\n');
  });

  // registered after the hook that runs the call's cleanup, so it runs after the kill
  onTestFinished(async () => {
    const result = await run;

    expect(result.exitCode).toBe(137);
  });
});
