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

  // The commit of each release tag that exists; unset: `<name>@<version>` is at the run's commit.
  readonly tags?: Readonly<Record<string, string>>;

  // The release tag read of this package fails with an error other than a missing tag.
  readonly tagReadFails?: boolean;
}

interface PackedTarball {
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly file: string;
  readonly sha256: string;
}

interface RunOptions {
  readonly paths?: string;
  readonly republish?: string;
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

  // The stand-in gh answers `api repos/<repo>/commits/<tag>` from the tags file, which holds one
  // tag=commit line each, fails like the real one for an unknown tag, and fails with another error
  // for a tag in the failing file.
  const ghStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "gh $*" >> "$dir/gh-calls.log"
tag=$(printf '%b' "$(sed 's/%/\\\\x/g' <<< "\${2##*/commits/}")")
if grep -qxF "$tag" "$dir/failing-tags"; then
  echo "gh: Server Error (HTTP 500)" >&2
  exit 1
fi
if ! grep -F "$tag=" "$dir/tags" | cut -d= -f2 | grep .; then
  echo "gh: No commit found for SHA: $tag (HTTP 422)" >&2
  exit 1
fi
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
  await writeFile(join(stubs, 'gh'), ghStub);
  await chmod(join(stubs, 'gh'), 0o755);
  await writeFile(join(stubs, 'gh-calls.log'), '');

  await writeFile(
    join(stubs, 'tags'),
    tarballs
      .flatMap((tarball) =>
        Object.entries(
          tarball.tags ?? {
            [`${tarball.name}@${tarball.version}`]: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          },
        ),
      )
      .map(([tag, sha]) => `${tag}=${sha}\n`)
      .join(''),
  );

  await writeFile(
    join(stubs, 'failing-tags'),
    tarballs
      .filter((tarball) => tarball.tagReadFails === true)
      .map((tarball) => `${tarball.name}@${tarball.version}\n`)
      .join(''),
  );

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

  const run = (
    packedList: string = JSON.stringify(packed),
    envOverrides: Readonly<Record<string, string>> = {},
  ) =>
    runBashScript({
      script: fileURLToPath(new URL('publish-npm-tarballs.sh', import.meta.url)),
      args: [],
      stubDirectory: stubs,
      env: {
        PACKED: packedList,
        TARBALLS: downloaded,
        PATHS: options.paths ?? '',
        REPOSITORY: 'zgeoff/example',
        SHA: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        GH_TOKEN: 'token',
        REPUBLISH: options.republish ?? '',
        ...envOverrides,
      },
    });

  const readCalls = async () => {
    const log = await readFile(join(stubs, 'calls.log'), 'utf8');

    return log
      .split('\n')
      .filter(Boolean)
      .map((call) => call.replaceAll(downloaded, '<tarballs>'));
  };

  const readTagReads = async () => {
    const log = await readFile(join(stubs, 'gh-calls.log'), 'utf8');

    return log.split('\n').filter(Boolean);
  };

  return { run, readCalls, readTagReads };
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

test('it does not publish a version whose release tag is at another commit', async () => {
  const ctx = await setupTest([
    {
      folder: 'std',
      name: '@zgeoff/std',
      version: '1.2.0',
      tags: { '@zgeoff/std@1.2.0': 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
    },
  ]);

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::@zgeoff/std@1.2.0: its release tag is at another commit (bbbbbbb), so this run's tarball is not that release\n`,
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual(['npm view @zgeoff/std@1.2.0 version']);
});

test('it publishes a version tagged v<version> at the run commit when its name tag is missing', async () => {
  const ctx = await setupTest([
    {
      folder: 'std',
      name: 'std',
      version: '8.25.0',
      tags: { 'v8.25.0': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    },
  ]);

  const result = await ctx.run();

  expect(result.exitCode).toBe(0);

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([
    'npm view std@8.25.0 version',
    'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
  ]);

  const reads = await ctx.readTagReads();

  expect(reads).toStrictEqual([
    'gh api repos/zgeoff/example/commits/std%408.25.0 --jq .sha',
    'gh api repos/zgeoff/example/commits/v8.25.0 --jq .sha',
  ]);
});

test('it reads a scoped tag with its @ and / encoded', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);

  await ctx.run();

  const reads = await ctx.readTagReads();

  expect(reads).toStrictEqual([
    'gh api repos/zgeoff/example/commits/%40zgeoff%2Fstd%401.2.0 --jq .sha',
  ]);
});

test('it skips with a warning and exits 0 when no release tag exists under either name', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0', tags: {} }]);
  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: has no release tag, so this run's tarball is not that release\n",
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual(['npm view @zgeoff/std@1.2.0 version']);
});

test('it fails a package whose tag read fails, and still publishes the others', async () => {
  const ctx = await setupTest([
    { folder: 'bad', name: '@zgeoff/bad', version: '1.0.0', tagReadFails: true },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const result = await ctx.run();

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toStartWith('::error::@zgeoff/bad@1.0.0: reading its release tag failed');

  const calls = await ctx.readCalls();

  expect(calls.filter((call) => call.startsWith('npm publish'))).toStrictEqual([
    'npm publish <tarballs>/good/good.tgz --ignore-scripts --provenance --access public',
  ]);
});

test('it publishes despite a tag at another commit when REPUBLISH is true, and warns', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'std',
        name: '@zgeoff/std',
        version: '1.2.0',
        tags: { '@zgeoff/std@1.2.0': 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      },
    ],
    { republish: 'true' },
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::@zgeoff/std@1.2.0: the tarball comes from aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa, not from the commit of its release tag (bbbbbbb)\n`,
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([
    'npm view @zgeoff/std@1.2.0 version',
    'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
  ]);
});

test('it publishes a version with no release tag when REPUBLISH is true, and warns', async () => {
  const ctx = await setupTest(
    [{ folder: 'std', name: '@zgeoff/std', version: '1.2.0', tags: {} }],
    { republish: 'true' },
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::@zgeoff/std@1.2.0: has no release tag, and the tarball comes from aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n`,
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls.filter((call) => call.startsWith('npm publish'))).toHaveLength(1);
});

test('it fails fast when REPOSITORY or SHA is unset', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run(undefined, { REPOSITORY: '' });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe('::error::REPOSITORY and SHA must be set\n');

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([]);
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

  const reads = await ctx.readTagReads();

  expect(reads).toStrictEqual([]);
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
    { paths: '["packages/chex"]' },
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
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    paths: '["packages/std","packages/missing"]',
  });

  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::PATHS names no packed package: packages/missing\n',
    stderr: '',
  });

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([]);
});
