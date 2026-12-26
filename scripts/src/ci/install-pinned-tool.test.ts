import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { startStubServer } from '@zgeoff/testing/server';
import { createTarArchive } from '../test-utils/create-tar-archive.ts';
import { installPinnedTool } from './install-pinned-tool.ts';
import { nodeFileSystem } from './node-file-system.ts';
import { runCommand } from './run-command.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-install-pinned-tool-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const runnerTemp = join(directory, 'runner');
  const githubPath = join(directory, 'github-path');

  await mkdir(runnerTemp);

  return { directory, runnerTemp, githubPath };
}

test('it installs a binary release into a runner folder on the PATH when the checksum matches', async () => {
  const ctx = await setupTest();

  await installPinnedTool({
    name: 'shfmt',
    pin: {
      url: `${startStubServer(() => new Response('fake shfmt\n')).url}/shfmt`,
      sha256: new Bun.CryptoHasher('sha256').update('fake shfmt\n').digest('hex'),
      packaging: 'binary',
      neededBy: 'shell check',
    },
    runnerTemp: ctx.runnerTemp,
    githubPath: ctx.githubPath,
    env: process.env,
    fileSystem: nodeFileSystem,
    runCommand,
  });

  const installed = await readFile(join(ctx.runnerTemp, 'shfmt-bin/shfmt'), 'utf8');
  const stats = await stat(join(ctx.runnerTemp, 'shfmt-bin/shfmt'));
  const githubPath = await readFile(ctx.githubPath, 'utf8');

  expect(installed).toBe('fake shfmt\n');
  expect(stats.mode & 0o777).toBe(0o755);
  expect(githubPath).toBe(`${join(ctx.runnerTemp, 'shfmt-bin')}\n`);
});

test('it installs a release that the host serves only after three passing faults', async () => {
  const ctx = await setupTest();

  let answeredCount = 0;

  const server = startStubServer(() => {
    answeredCount += 1;

    return answeredCount <= 3
      ? new Response('busy', { status: 503 })
      : new Response('fake shfmt\n');
  });

  // curl's own waits span 7 s over three faults, so a .curlrc shortens each one. curl before 8.16.0
  // rejects a fractional delay and keeps those waits; retry-max-time fails it in about 3 s.
  await writeFile(join(ctx.directory, '.curlrc'), 'retry-delay = 0.2\nretry-max-time = 3\n');

  await installPinnedTool({
    name: 'shfmt',
    pin: {
      url: `${server.url}/shfmt`,
      sha256: new Bun.CryptoHasher('sha256').update('fake shfmt\n').digest('hex'),
      packaging: 'binary',
      neededBy: 'shell check',
    },
    runnerTemp: ctx.runnerTemp,
    githubPath: ctx.githubPath,
    env: { ...process.env, CURL_HOME: ctx.directory },
    fileSystem: nodeFileSystem,
    runCommand,
  });

  const installed = await readFile(join(ctx.runnerTemp, 'shfmt-bin/shfmt'), 'utf8');

  expect({ installed, answeredCount }).toStrictEqual({
    installed: 'fake shfmt\n',
    answeredCount: 4,
  });
});

test('it installs nothing when the download fails its checksum', async () => {
  const ctx = await setupTest();

  const installing = installPinnedTool({
    name: 'shfmt',
    pin: {
      url: `${startStubServer(() => new Response('fake shfmt\n')).url}/shfmt`,
      sha256: '0'.repeat(64),
      packaging: 'binary',
      neededBy: 'shell check',
    },
    runnerTemp: ctx.runnerTemp,
    githubPath: ctx.githubPath,
    env: process.env,
    fileSystem: nodeFileSystem,
    runCommand,
  });

  await expect(installing).rejects.toThrow(
    `shfmt: the download's sha256 is ${new Bun.CryptoHasher('sha256').update('fake shfmt\n').digest('hex')}, not the pinned ${'0'.repeat(64)}`,
  );

  const runnerFiles = await readdir(ctx.runnerTemp);
  const wrotePath = await Bun.file(ctx.githubPath).exists();

  expect(runnerFiles).toStrictEqual([]);
  expect(wrotePath).toBeFalse();
});

test('it installs only the tool from a release archive into a runner folder on the PATH', async () => {
  const ctx = await setupTest();

  const archive = await createTarArchive(ctx.directory, {
    actionlint: { content: 'fake actionlint\n', mode: 0o755 },
    'README.md': { content: 'fake readme\n', mode: 0o644 },
  });

  await installPinnedTool({
    name: 'actionlint',
    pin: {
      url: `${startStubServer(() => new Response(archive)).url}/actionlint.tar.gz`,
      sha256: new Bun.CryptoHasher('sha256').update(archive).digest('hex'),
      packaging: 'tar.gz',
      neededBy: 'workflows check',
    },
    runnerTemp: ctx.runnerTemp,
    githubPath: ctx.githubPath,
    env: process.env,
    fileSystem: nodeFileSystem,
    runCommand,
  });

  const installed = await readdir(join(ctx.runnerTemp, 'actionlint-bin'));
  const binary = await readFile(join(ctx.runnerTemp, 'actionlint-bin/actionlint'), 'utf8');
  const stats = await stat(join(ctx.runnerTemp, 'actionlint-bin/actionlint'));
  const githubPath = await readFile(ctx.githubPath, 'utf8');

  expect(installed).toStrictEqual(['actionlint']);
  expect(binary).toBe('fake actionlint\n');
  expect(stats.mode & 0o777).toBe(0o755);
  expect(githubPath).toBe(`${join(ctx.runnerTemp, 'actionlint-bin')}\n`);
});

test('it extracts nothing from a release archive that fails its checksum', async () => {
  const ctx = await setupTest();

  const archive = await createTarArchive(ctx.directory, {
    actionlint: { content: 'fake actionlint\n', mode: 0o755 },
  });

  const installing = installPinnedTool({
    name: 'actionlint',
    pin: {
      url: `${startStubServer(() => new Response(archive)).url}/actionlint.tar.gz`,
      sha256: '0'.repeat(64),
      packaging: 'tar.gz',
      neededBy: 'workflows check',
    },
    runnerTemp: ctx.runnerTemp,
    githubPath: ctx.githubPath,
    env: process.env,
    fileSystem: nodeFileSystem,
    runCommand,
  });

  await expect(installing).rejects.toThrow("actionlint: the download's sha256 is");

  const runnerFiles = await readdir(ctx.runnerTemp);
  const wrotePath = await Bun.file(ctx.githubPath).exists();

  expect(runnerFiles).toStrictEqual([]);
  expect(wrotePath).toBeFalse();
});
