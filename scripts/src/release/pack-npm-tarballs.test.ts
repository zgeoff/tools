import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBashScript } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';

interface MockPackage {
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly private?: boolean;
}

async function setupTest(packages: readonly MockPackage[]) {
  // The stand-in bun logs its calls and writes a tarball named for the package folder, with the
  // folder as its content.
  const bunStub = `#!/usr/bin/env bash
echo "bun $(basename "$PWD") $*" >> "$(dirname "$0")/calls.log"
if [ "$1 $2" = "run build" ] && [ -f "$(dirname "$0")/build-fails" ]; then
  exit 1
fi
if [ "$1 $2" = "pm pack" ]; then
  basename "$PWD" > "$4/$(basename "$PWD")-1.0.0.tgz"
fi
`;

  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-pack-npm-tarballs-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');
  const root = join(directory, 'repo');
  const outputPath = join(directory, 'output');

  await mkdir(stubs);
  await writeFile(join(stubs, 'bun'), bunStub);
  await chmod(join(stubs, 'bun'), 0o755);
  await writeFile(outputPath, '');

  for (const pkg of packages) {
    await mkdir(join(root, pkg.folder), { recursive: true });

    await writeFile(
      join(root, pkg.folder, 'package.json'),
      JSON.stringify({ name: pkg.name, version: pkg.version, private: pkg.private }),
    );
  }

  const run = () =>
    runBashScript({
      script: fileURLToPath(new URL('pack-npm-tarballs.sh', import.meta.url)),
      args: [],
      stubDirectory: stubs,
      tempDirectory: directory,
      commands: ['basename', 'bash', 'cut', 'dirname', 'jq', 'ls', 'mkdir', 'sha256sum'],
      env: { TARBALLS: join(directory, 'tarballs'), GITHUB_OUTPUT: outputPath },
      cwd: root,
    });

  const readPacked = async () => {
    const output = await readFile(outputPath, 'utf8');

    const packed: unknown = JSON.parse(output.replace(/^packed=/u, ''));

    return packed;
  };

  const readCalls = async () => {
    const log = await readFile(join(stubs, 'calls.log'), 'utf8');

    return log.split('\n');
  };

  const failBuild = () => writeFile(join(stubs, 'build-fails'), '');

  return { run, readPacked, readCalls, failBuild, tarballs: join(directory, 'tarballs') };
}

test('it packs a package and lists its tarball with the SHA-256 of the file', async () => {
  const ctx = await setupTest([{ folder: 'packages/std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run();

  const sha256 = new Bun.CryptoHasher('sha256').update('std\n').digest('hex');

  const packed = await ctx.readPacked();
  const tarball = await readFile(join(ctx.tarballs, 'std/std-1.0.0.tgz'), 'utf8');

  expect(result.exitCode).toBe(0);

  expect(packed).toStrictEqual([
    {
      folder: 'packages/std',
      name: '@zgeoff/std',
      version: '1.2.0',
      file: 'std/std-1.0.0.tgz',
      sha256,
    },
  ]);

  expect(tarball).toBe('std\n');
});

test('it builds every package once, from the repo root, before the first pack', async () => {
  const ctx = await setupTest([
    { folder: 'packages/agent-hooks', name: '@zgeoff/agent-hooks', version: '1.0.0' },
    { folder: 'packages/skill-gate', name: '@zgeoff/skill-gate', version: '2.0.0' },
  ]);

  const result = await ctx.run();
  const calls = await ctx.readCalls();
  const packed = await ctx.readPacked();

  expect(result.exitCode).toBe(0);
  expect(calls.filter((call) => call.includes(' run '))).toStrictEqual(['bun repo run build']);
  expect(calls[0]).toBe('bun repo run build');

  expect(packed).toStrictEqual([
    expect.objectContaining({ name: '@zgeoff/agent-hooks' }),
    expect.objectContaining({ name: '@zgeoff/skill-gate' }),
  ]);
});

test('it packs nothing and fails when the build fails', async () => {
  const ctx = await setupTest([{ folder: 'packages/std', name: '@zgeoff/std', version: '1.2.0' }]);

  await ctx.failBuild();

  const result = await ctx.run();
  const calls = await ctx.readCalls();

  expect(result.exitCode).not.toBe(0);
  expect(calls.filter((call) => call.includes(' pm pack '))).toStrictEqual([]);
});

test('it skips a private package', async () => {
  const ctx = await setupTest([
    { folder: 'packages/hidden', name: '@zgeoff/hidden', version: '0.1.0', private: true },
    { folder: 'packages/std', name: '@zgeoff/std', version: '1.2.0' },
  ]);

  const result = await ctx.run();
  const packed = await ctx.readPacked();

  expect(result.stdout).toStartWith('skipping @zgeoff/hidden: private\n');
  expect(packed).toStrictEqual([expect.objectContaining({ name: '@zgeoff/std' })]);
});
