import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { runBashScript } from '../test-utils/run-bash-script.ts';

interface MockTarball {
  // The tarball's folder under the download folder, and the last part of its package folder.
  readonly folder: string;
  readonly name: string;
  readonly version: string;

  // The package folder in the packing job's list; unset: `packages/<folder>`.
  readonly packedFolder?: string;

  // What the packing job listed as the digest; unset: the digest of the file.
  readonly listedSHA256?: string;

  // The version npm already holds; unset: npm holds none.
  readonly published?: string;

  // A name whose npm publish fails.
  readonly failsToPublish?: boolean;

  // The version file and key in the packing job's list; unset: `<folder>/package.json` and
  // `version`.
  readonly versionFile?: string;
  readonly versionKey?: string;

  // The text of the version file at the parent commit (the package's package.json by default); unset: the file does not exist
  // there, so GitHub answers 404.
  readonly manifestAtParent?: string;

  // Reading the package's package.json at the parent fails with an error other than a 404.
  readonly manifestReadFails?: boolean;
}

interface PackedTarball {
  readonly versionFile?: string;
  readonly versionKey?: string;
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly file: string;
  readonly sha256: string;
}

interface RunOptions {
  readonly paths?: string;
  readonly republish?: string;

  // What the parent read prints; unset: a commit SHA. An empty string stands for a root commit.
  readonly parent?: string;

  // The parent read fails.
  readonly parentReadFails?: boolean;
  readonly env?: Readonly<Record<string, string>>;
}

async function setupTest(tarballs: readonly MockTarball[], options: RunOptions = {}) {
  // The stand-in npm answers `view` from the published list and fails `publish` for a failing file.
  const npmStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "npm $*" >> "$dir/calls.log"
case "$1" in
  view) grep -F "$2=" "$dir/published" | cut -d= -f2 ;;
  publish) ! grep -qxF "$(basename "$2")" "$dir/failing" ;;
esac
`;

  // The stand-in gh answers the commit read with the parent file, and a contents read with the
  // manifest file of that path, a 404 when there is none, and a server error for a failing path.
  const ghStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "gh $*" >> "$dir/gh-calls.log"
case "$2" in
  */commits/*)
    if [ "$(cat "$dir/parent-fails")" = true ]; then
      echo "gh: Server Error (HTTP 500)" >&2
      exit 1
    fi
    cat "$dir/parent"
    ;;
  */contents/*)
    path=\${2#*/contents/}
    path=\${path%%\\?*}
    if grep -qxF "$path" "$dir/contents-failing"; then
      echo "gh: Server Error (HTTP 500)" >&2
      exit 1
    fi
    if [ ! -f "$dir/manifests/\${path//\\//_}" ]; then
      echo "gh: Not Found (HTTP 404)" >&2
      exit 1
    fi
    cat "$dir/manifests/\${path//\\//_}"
    ;;
esac
`;

  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-publish-npm-tarballs-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');
  const downloaded = join(directory, 'tarballs');

  await mkdir(join(stubs, 'manifests'), { recursive: true });
  await writeFile(join(stubs, 'npm'), npmStub);
  await chmod(join(stubs, 'npm'), 0o755);
  await writeFile(join(stubs, 'calls.log'), '');
  await writeFile(join(stubs, 'gh'), ghStub);
  await chmod(join(stubs, 'gh'), 0o755);
  await writeFile(join(stubs, 'gh-calls.log'), '');
  await writeFile(join(stubs, 'parent'), options.parent ?? 'c'.repeat(40));
  await writeFile(join(stubs, 'parent-fails'), String(options.parentReadFails === true));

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

  await writeFile(
    join(stubs, 'contents-failing'),
    tarballs
      .filter((tarball) => tarball.manifestReadFails === true)
      .map((tarball) => `${tarball.packedFolder ?? `packages/${tarball.folder}`}/package.json\n`)
      .join(''),
  );

  const packed: PackedTarball[] = [];

  for (const tarball of tarballs) {
    const content = `content of ${tarball.folder}\n`;
    const file = `${tarball.folder}/${tarball.folder}.tgz`;
    const packedFolder = tarball.packedFolder ?? `packages/${tarball.folder}`;

    await mkdir(join(downloaded, tarball.folder), { recursive: true });
    await writeFile(join(downloaded, file), content);

    packed.push({
      ...(tarball.versionFile === undefined ? {} : { versionFile: tarball.versionFile }),
      ...(tarball.versionKey === undefined ? {} : { versionKey: tarball.versionKey }),
      folder: packedFolder,
      name: tarball.name,
      version: tarball.version,
      file,
      sha256: tarball.listedSHA256 ?? new Bun.CryptoHasher('sha256').update(content).digest('hex'),
    });
  }

  for (const tarball of tarballs.filter((entry) => entry.manifestAtParent !== undefined)) {
    const manifestPath = join(
      tarball.versionFile ??
        join(tarball.packedFolder ?? `packages/${tarball.folder}`, 'package.json'),
    );

    await writeFile(
      join(stubs, 'manifests', manifestPath.replaceAll('/', '_')),
      tarball.manifestAtParent ?? '',
    );
  }

  const readCalls = async (log: string) => {
    const calls = await readFile(join(stubs, log), 'utf8');

    return calls
      .split('\n')
      .filter(Boolean)
      .map((call) => call.replaceAll(downloaded, '<tarballs>'));
  };

  // The script's result with every npm call it made.
  const run = async (packedList: string = JSON.stringify(packed)) => {
    const result = await runBashScript({
      script: fileURLToPath(new URL('publish-npm-tarballs.sh', import.meta.url)),
      args: [],
      stubDirectory: stubs,
      env: {
        PACKED: packedList,
        TARBALLS: downloaded,
        PATHS: options.paths ?? '',
        REPOSITORY: 'zgeoff/example',
        SHA: 'a'.repeat(40),
        GH_TOKEN: 'token',
        REPUBLISH: options.republish ?? '',
        ...options.env,
      },
    });

    return { ...result, npmCalls: await readCalls('calls.log') };
  };

  const readGHCalls = () => readCalls('gh-calls.log');

  return { run, readGHCalls };
}

test('it publishes a tarball with no scripts and with provenance', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes a version whose parent commit holds an older one', async () => {
  const ctx = await setupTest([
    {
      folder: 'std',
      name: '@zgeoff/std',
      version: '1.2.0',
      manifestAtParent: '{"name":"@zgeoff/std","version":"1.1.0"}',
    },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it skips a version whose parent commit holds the same one, and exits 0', async () => {
  const ctx = await setupTest([
    {
      folder: 'std',
      name: '@zgeoff/std',
      version: '1.2.0',
      manifestAtParent: '{"name":"@zgeoff/std","version":"1.2.0"}',
    },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: this run's commit did not set this version, so its tarball holds commits past the release\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it publishes a package that its parent commit does not hold', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes every version when the run commit has no parent', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'std',
        name: '@zgeoff/std',
        version: '1.2.0',
        manifestAtParent: '{"version":"1.2.0"}',
      },
    ],
    { parent: '' },
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it fails and publishes nothing when the read of the parent commit fails', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    parentReadFails: true,
  });

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::reading the first parent of ${'a'.repeat(40)} failed\n`,
    stderr: 'gh: Server Error (HTTP 500)\n',
    npmCalls: [],
  });
});

test('it fails and publishes nothing when the parent read prints a value that is no SHA', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    parent: 'not-a-sha',
  });

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::the first parent of ${'a'.repeat(40)} is not a commit SHA: not-a-sha\n`,
    stderr: '',
    npmCalls: [],
  });
});

test('it fails a package whose version read fails with a server error, and does not publish it', async () => {
  const ctx = await setupTest([
    { folder: 'bad', name: '@zgeoff/bad', version: '1.0.0', manifestReadFails: true },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@zgeoff/bad@1.0.0: reading the version from packages/bad/package.json at ${'c'.repeat(40)} failed: gh: Server Error (HTTP 500)\n`,
    stderr: '',
    npmCalls: ['npm view @zgeoff/bad@1.0.0 version'],
  });
});

test('it publishes the other packages when one version read fails', async () => {
  const ctx = await setupTest([
    { folder: 'bad', name: '@zgeoff/bad', version: '1.0.0', manifestReadFails: true },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@zgeoff/bad@1.0.0: reading the version from packages/bad/package.json at ${'c'.repeat(40)} failed: gh: Server Error (HTTP 500)\n`,
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/bad@1.0.0 version',
      'npm view @zgeoff/good@2.0.0 version',
      'npm publish <tarballs>/good/good.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it fails a package whose parent package.json is not JSON, and does not publish it', async () => {
  const ctx = await setupTest([
    { folder: 'std', name: '@zgeoff/std', version: '1.2.0', manifestAtParent: '{not json' },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@zgeoff/std@1.2.0: reading the version from packages/std/package.json at ${'c'.repeat(40)} failed: it holds no readable version under version\n`,
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it fails a package whose parent package.json has no version, and does not publish it', async () => {
  const ctx = await setupTest([
    {
      folder: 'std',
      name: '@zgeoff/std',
      version: '1.2.0',
      manifestAtParent: '{"name":"@zgeoff/std"}',
    },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@zgeoff/std@1.2.0: reading the version from packages/std/package.json at ${'c'.repeat(40)} failed: it holds no readable version under version\n`,
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it publishes a version its commit did not set when REPUBLISH is true, and warns', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'std',
        name: '@zgeoff/std',
        version: '1.2.0',
        manifestAtParent: '{"version":"1.2.0"}',
      },
    ],
    { republish: 'true' },
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::@zgeoff/std@1.2.0: publishing from aaaaaaa, which did not set this version\n',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it skips a version npm holds already, and reads no package.json for it', async () => {
  const ctx = await setupTest([
    { folder: 'std', name: '@zgeoff/std', version: '1.2.0', published: '1.2.0' },
  ]);

  const result = await ctx.run();
  const ghCalls = await ctx.readGHCalls();

  expect({ ...result, ghCalls }).toStrictEqual({
    exitCode: 0,
    stdout: 'skipping @zgeoff/std@1.2.0: already published\n',
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
    ghCalls: [`gh api repos/zgeoff/example/commits/${'a'.repeat(40)} --jq .parents[0].sha // ""`],
  });
});

test('it reads package.json at the root for a package in the root folder', async () => {
  const ctx = await setupTest([
    {
      folder: 'root',
      packedFolder: '.',
      name: 'std',
      version: '8.25.0',
      manifestAtParent: '{"version":"8.25.0"}',
    },
  ]);

  const result = await ctx.run();
  const ghCalls = await ctx.readGHCalls();

  expect({ ...result, ghCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::std@8.25.0: this run's commit did not set this version, so its tarball holds commits past the release\n",
    stderr: '',
    npmCalls: ['npm view std@8.25.0 version'],
    ghCalls: [
      `gh api repos/zgeoff/example/commits/${'a'.repeat(40)} --jq .parents[0].sha // ""`,
      `gh api repos/zgeoff/example/contents/package.json?ref=${'c'.repeat(40)} -H Accept: application/vnd.github.raw+json`,
    ],
  });
});

test('it publishes a version that differs from the one in the named version file and key', async () => {
  const ctx = await setupTest([
    {
      folder: 'contract',
      packedFolder: 'libs/contract',
      name: '@zgeoff/contract',
      version: '0.145.0',
      versionFile: '.release-please-manifest.json',
      versionKey: '.',
      manifestAtParent: '{".":"0.144.0"}',
    },
  ]);

  const result = await ctx.run();
  const ghCalls = await ctx.readGHCalls();

  expect({ ...result, ghCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/contract@0.145.0 version',
      'npm publish <tarballs>/contract/contract.tgz --ignore-scripts --provenance --access public',
    ],
    ghCalls: [
      `gh api repos/zgeoff/example/commits/${'a'.repeat(40)} --jq .parents[0].sha // ""`,
      `gh api repos/zgeoff/example/contents/.release-please-manifest.json?ref=${'c'.repeat(40)} -H Accept: application/vnd.github.raw+json`,
    ],
  });
});

test('it skips a version that equals the one in the named version file and key', async () => {
  const ctx = await setupTest([
    {
      folder: 'contract',
      packedFolder: 'libs/contract',
      name: '@zgeoff/contract',
      version: '0.145.0',
      versionFile: './.release-please-manifest.json',
      versionKey: '.',
      manifestAtParent: '{".":"0.145.0"}',
    },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/contract@0.145.0: this run's commit did not set this version, so its tarball holds commits past the release\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/contract@0.145.0 version'],
  });
});

test('it reads the version key of a named version file when the entry names no key', async () => {
  const ctx = await setupTest([
    {
      folder: 'std',
      name: '@zgeoff/std',
      version: '1.2.0',
      versionFile: 'meta/version.json',
      manifestAtParent: '{"version":"1.2.0"}',
    },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: this run's commit did not set this version, so its tarball holds commits past the release\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it fails when REPOSITORY is unset, and publishes nothing', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    env: { REPOSITORY: '' },
  });

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::REPOSITORY and SHA must be set\n',
    stderr: '',
    npmCalls: [],
  });
});

test('it never publishes a tarball whose SHA-256 differs from the list', async () => {
  const ctx = await setupTest([
    { folder: 'std', name: '@zgeoff/std', version: '1.2.0', listedSHA256: 'f'.repeat(64) },
    { folder: 'chex', name: '@zgeoff/chex', version: '2.0.0' },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@zgeoff/std@1.2.0: the tarball is missing or its SHA-256 is not ${'f'.repeat(64)}\n`,
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm view @zgeoff/chex@2.0.0 version',
      'npm publish <tarballs>/chex/chex.tgz --ignore-scripts --provenance --access public',
    ],
  });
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
    npmCalls: [
      'npm view @zgeoff/bad@1.0.0 version',
      'npm publish <tarballs>/bad/bad.tgz --ignore-scripts --provenance --access public',
      'npm view @zgeoff/good@2.0.0 version',
      'npm publish <tarballs>/good/good.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes only the listed package folders', async () => {
  const ctx = await setupTest(
    [
      { folder: 'std', name: '@zgeoff/std', version: '1.2.0' },
      { folder: 'chex', name: '@zgeoff/chex', version: '2.0.0' },
    ],
    { paths: '["packages/chex"]' },
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/chex@2.0.0 version',
      'npm publish <tarballs>/chex/chex.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it fails and publishes nothing when the list is not JSON', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run('not-json');

  expect(result.exitCode).not.toBe(0);
  expect(result.npmCalls).toStrictEqual([]);
});

test('it fails and publishes nothing when a listed folder was not packed', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    paths: '["packages/std","packages/missing"]',
  });

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::PATHS names no packed package: packages/missing\n',
    stderr: '',
    npmCalls: [],
  });
});
