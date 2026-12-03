import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { runBashScript } from '../test-utils/run-bash-script.ts';

interface MockTarball {
  readonly folder: string;
  readonly name: string;
  readonly version: string;

  // What the packing job listed as the digest; unset: the digest of the file.
  readonly listedSHA256?: string;

  // The version npm already holds; unset: npm holds none.
  readonly published?: string;

  // A name whose npm publish fails.
  readonly failsToPublish?: boolean;
}

interface PackedTarball {
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly file: string;
  readonly sha256: string;
}

async function setupTest(tarballs: readonly MockTarball[], paths = '') {
  // The stand-in npm answers `view` from the published list and fails `publish` for a failing file.
  const npmStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "npm $*" >> "$dir/calls.log"
case "$1" in
  view) grep -F "$2=" "$dir/published" | cut -d= -f2 ;;
  publish) ! grep -qxF "$(basename "$2")" "$dir/failing" ;;
esac
`;

  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-publish-npm-tarballs-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');
  const downloaded = join(directory, 'tarballs');

  await mkdir(stubs);
  await writeFile(join(stubs, 'npm'), npmStub);
  await chmod(join(stubs, 'npm'), 0o755);
  await writeFile(join(stubs, 'calls.log'), '');

  await writeFile(
    join(stubs, 'published'),
    tarballs
      .filter((tarball) => tarball.published !== undefined)
      .map((tarball) => `${tarball.name}@${tarball.version}=${tarball.published}\n`)
      .join(''),
  );

  await writeFile(
    join(stubs, 'failing'),
    tarballs
      .filter((tarball) => tarball.failsToPublish === true)
      .map((tarball) => `${tarball.folder}.tgz\n`)
      .join(''),
  );

  const packed: PackedTarball[] = [];

  for (const tarball of tarballs) {
    const content = `content of ${tarball.folder}\n`;
    const file = `${tarball.folder}/${tarball.folder}.tgz`;

    await mkdir(join(downloaded, tarball.folder), { recursive: true });
    await writeFile(join(downloaded, file), content);

    packed.push({
      folder: `packages/${tarball.folder}`,
      name: tarball.name,
      version: tarball.version,
      file,
      sha256: tarball.listedSHA256 ?? new Bun.CryptoHasher('sha256').update(content).digest('hex'),
    });
  }

  const run = (packedList: string = JSON.stringify(packed)) =>
    runBashScript({
      script: fileURLToPath(new URL('publish-npm-tarballs.sh', import.meta.url)),
      args: [],
      stubDirectory: stubs,
      env: { PACKED: packedList, TARBALLS: downloaded, PATHS: paths },
    });

  const readCalls = async () => {
    const log = await readFile(join(stubs, 'calls.log'), 'utf8');

    return log
      .split('\n')
      .filter(Boolean)
      .map((call) => call.replaceAll(downloaded, '<tarballs>'));
  };

  return { run, readCalls };
}

test('it publishes a tarball with no scripts and with provenance', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run();

  expect(result.exitCode).toBe(0);

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([
    'npm view @zgeoff/std@1.2.0 version',
    'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
  ]);
});

test('it skips a version npm holds already', async () => {
  const ctx = await setupTest([
    { folder: 'std', name: '@zgeoff/std', version: '1.2.0', published: '1.2.0' },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: 'skipping @zgeoff/std@1.2.0: already published\n',
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual(['npm view @zgeoff/std@1.2.0 version']);
});

test('it never publishes a tarball whose SHA-256 differs from the list', async () => {
  const ctx = await setupTest([
    { folder: 'std', name: '@zgeoff/std', version: '1.2.0', listedSHA256: 'f'.repeat(64) },
    { folder: 'chex', name: '@zgeoff/chex', version: '2.0.0' },
  ]);

  const result = await ctx.run();

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toStartWith('::error::@zgeoff/std@1.2.0: the tarball is missing or');

  const calls = await ctx.readCalls();

  expect(calls.filter((call) => call.startsWith('npm publish'))).toStrictEqual([
    'npm publish <tarballs>/chex/chex.tgz --ignore-scripts --provenance --access public',
  ]);
});

test('it publishes the rest after one package fails, then fails', async () => {
  const ctx = await setupTest([
    { folder: 'bad', name: '@zgeoff/bad', version: '1.0.0', failsToPublish: true },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::@zgeoff/bad@1.0.0 failed to publish\n',
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls.filter((call) => call.startsWith('npm publish'))).toHaveLength(2);
});

test('it publishes only the listed package folders', async () => {
  const ctx = await setupTest(
    [
      { folder: 'std', name: '@zgeoff/std', version: '1.2.0' },
      { folder: 'chex', name: '@zgeoff/chex', version: '2.0.0' },
    ],
    '["packages/chex"]',
  );

  await ctx.run();

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([
    'npm view @zgeoff/chex@2.0.0 version',
    'npm publish <tarballs>/chex/chex.tgz --ignore-scripts --provenance --access public',
  ]);
});

test('it fails and publishes nothing when the list is not JSON', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run('not-json');

  expect(result.exitCode).not.toBe(0);

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([]);
});

test('it fails and publishes nothing when a listed folder was not packed', async () => {
  const ctx = await setupTest(
    [{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }],
    '["packages/std","packages/missing"]',
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::PATHS names no packed package: packages/missing\n',
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([]);
});
