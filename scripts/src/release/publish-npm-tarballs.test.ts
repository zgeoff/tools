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

  // The version the package's next dist-tag points at; unset: the package has no next tag.
  readonly nextTag?: string;

  // Fields the tarball's package.json holds beside its name and version.
  readonly manifestFields?: Readonly<Record<string, unknown>>;
}

interface PackedTarball {
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly file: string;
  readonly sha256: string;
}

interface TagNode {
  readonly name: string;
  readonly target: { readonly oid: string; readonly target?: { readonly oid: string } };
}

interface RunOptions {
  readonly paths?: string;
  readonly republish?: string;

  // What the tags query prints; unset: one plain tag at the run's commit.
  readonly tagsAnswer?: string;

  // The pages the tags query returns, each a list of tags; unset: one page with a plain tag
  // `<name>@<version>` at the run's commit for each tarball.
  readonly tagPages?: readonly (readonly TagNode[])[];

  // The tags query fails.
  readonly tagsFail?: boolean;

  // npm fails to read a package's dist-tags.
  readonly distTagsFail?: boolean;
  readonly env?: Readonly<Record<string, string>>;
}

async function setupTest(tarballs: readonly MockTarball[], options: RunOptions = {}) {
  // The stand-in npm answers `view` from the published list or the next tags, and fails `publish`
  // for a failing file.
  const npmStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "npm $*" >> "$dir/calls.log"
case "$1 $3" in
  "view dist-tags")
    [ "$(cat "$dir/dist-tags-fail")" != true ] || exit 1
    next=$(grep -F "$2=" "$dir/next-tags" | cut -d= -f2)
    if [ -n "$next" ]; then echo "{\\"next\\":\\"$next\\"}"; else echo '{}'; fi
    ;;
  view*) grep -F "$2=" "$dir/published" | cut -d= -f2 ;;
  publish*) ! grep -qxF "$(basename "$2")" "$dir/failing" ;;
esac
`;

  // The stand-in gh prints the answer file for the tags query, or fails.
  const ghStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "gh $*" >> "$dir/gh-calls.log"
if [ "$(cat "$dir/gh-fails")" = true ]; then
  echo "gh: Server Error (HTTP 500)" >&2
  exit 1
fi
cat "$dir/gh-answer"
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
  await writeFile(join(stubs, 'gh-fails'), String(options.tagsFail === true));
  await writeFile(join(stubs, 'dist-tags-fail'), String(options.distTagsFail === true));

  const pages = options.tagPages ?? [
    tarballs.map((tarball) => ({
      name: `${tarball.name}@${tarball.version}`,
      target: { oid: 'a'.repeat(40) },
    })),
  ];

  await writeFile(
    join(stubs, 'gh-answer'),
    options.tagsAnswer ??
      pages
        .map((nodes) => JSON.stringify({ data: { repository: { refs: { nodes } } } }))
        .join('\n'),
  );

  await writeFile(
    join(stubs, 'published'),
    tarballs
      .filter((tarball) => tarball.published !== undefined)
      .map((tarball) => `${tarball.name}@${tarball.version}=${tarball.published}\n`)
      .join(''),
  );

  await writeFile(
    join(stubs, 'next-tags'),
    tarballs
      .filter((tarball) => tarball.nextTag !== undefined)
      .map((tarball) => `${tarball.name}=${tarball.nextTag}\n`)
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
    const file = `${tarball.folder}/${tarball.folder}.tgz`;
    const source = join(directory, 'sources', tarball.folder);
    const manifest = { name: tarball.name, version: tarball.version, ...tarball.manifestFields };

    await mkdir(join(source, 'package'), { recursive: true });
    await writeFile(join(source, 'package', 'package.json'), JSON.stringify(manifest));
    await mkdir(join(downloaded, tarball.folder), { recursive: true });

    await Bun.spawn(['tar', '-czf', join(downloaded, file), '-C', source, 'package']).exited;

    const content = await readFile(join(downloaded, file));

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

  const readCalls = async () => {
    const log = await readFile(join(stubs, 'calls.log'), 'utf8');

    return log
      .split('\n')
      .filter(Boolean)
      .map((call) => call.replaceAll(downloaded, '<tarballs>'));
  };

  const readGHCalls = async () => {
    const log = await readFile(join(stubs, 'gh-calls.log'), 'utf8');

    return log.split('\n').filter(Boolean);
  };

  return { run, readCalls, readGHCalls };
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

test('it publishes when a tag named <name>@<version> points at the run commit', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: '@zgeoff/std@1.2.0', target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes when a tag named v<version> points at the run commit', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: 'v1.2.0', target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes when a tag named <package>-v<version> points at the run commit', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: 'std-v1.2.0', target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes when an annotated tag for the version points at the run commit', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [
      [{ name: 'v1.2.0', target: { oid: 'd'.repeat(40), target: { oid: 'a'.repeat(40) } } }],
    ],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes when the tag for the version is on the second page', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [
      [{ name: 'sync-v33', target: { oid: 'a'.repeat(40) } }],
      [{ name: 'v1.2.0', target: { oid: 'a'.repeat(40) } }],
    ],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it warns and does not publish when the tag at the commit names another version', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: 'v1.3.0', target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it warns and does not publish when only a sync tag is at the commit', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: 'sync-v33', target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it does not match v11.2.0 to version 1.2.0', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: 'v11.2.0', target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it warns and does not publish when no tag is at the commit', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagPages: [[{ name: 'v1.2.0', target: { oid: 'c'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it prints no warning when no tag is at the commit and npm holds every version', async () => {
  const ctx = await setupTest(
    [{ folder: 'std', name: '@zgeoff/std', version: '1.2.0', published: '1.2.0' }],
    { tagPages: [[]] },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: 'skipping @zgeoff/std@1.2.0: already published\n',
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it publishes the package that has a tag and warns for the one that has none', async () => {
  const ctx = await setupTest(
    [
      { folder: 'std', name: '@zgeoff/std', version: '1.2.0' },
      { folder: 'chex', name: '@zgeoff/chex', version: '2.0.0' },
    ],
    { tagPages: [[{ name: '@zgeoff/chex@2.0.0', target: { oid: 'a'.repeat(40) } }]] },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@zgeoff/std@1.2.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n",
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm view @zgeoff/chex@2.0.0 version',
      'npm publish <tarballs>/chex/chex.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it fails and makes no npm call when nodes is an object', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagsAnswer: '{"data":{"repository":{"refs":{"nodes":{"name":"v1.2.0"}}}}}',
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::reading the tags of zgeoff/example failed\n',
    stderr: '',
    npmCalls: [],
  });
});

test('it fails and makes no npm call when the tags query fails', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    tagsFail: true,
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::reading the tags of zgeoff/example failed\n',
    stderr: '',
    npmCalls: [],
  });
});

test('it publishes with a warning and makes no gh call when REPUBLISH is true', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    republish: 'true',
    tagsFail: true,
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();
  const ghCalls = await ctx.readGHCalls();

  expect({ ...result, npmCalls, ghCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '::warning::publishing from aaaaaaa without checking for a release tag\n',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
    ghCalls: [],
  });
});

test('it fails fast when REPOSITORY is unset', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    env: { REPOSITORY: '' },
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::REPOSITORY and SHA must be set\n',
    stderr: '',
    npmCalls: [],
  });
});

test('it publishes a -next version under the next tag with no gh call when DIST_TAG is next', async () => {
  const ctx = await setupTest(
    [{ folder: 'client', name: '@zgeoff/client', version: '9.0.0-next.1234' }],
    { env: { DIST_TAG: 'next' }, tagPages: [[]] },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();
  const ghCalls = await ctx.readGHCalls();

  expect({ ...result, npmCalls, ghCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/client dist-tags --json',
      'npm view @zgeoff/client@9.0.0-next.1234 version',
      'npm view @zgeoff/client dist-tags --json',
      'npm publish <tarballs>/client/client.tgz --ignore-scripts --provenance --access public --tag next',
    ],
    ghCalls: [],
  });
});

test.each(['7.14.0', '7.14.0+build-next.7', '7.14.0-next.7.1'])(
  'it skips %s, which is not a -next version, when DIST_TAG is next',
  async (version) => {
    const ctx = await setupTest([{ folder: 'gateway', name: '@zgeoff/gateway', version }], {
      env: { DIST_TAG: 'next' },
    });

    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect({ ...result, npmCalls }).toStrictEqual({
      exitCode: 0,
      stdout: `skipping @zgeoff/gateway@${version}: not a -next version\n`,
      stderr: '',
      npmCalls: [],
    });
  },
);

test('it skips a next build when the next tag holds a later run, even under a lower version', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'client',
        name: '@zgeoff/client',
        version: '9.0.0-next.1234',
        nextTag: '8.26.0-next.1300',
      },
    ],
    { env: { DIST_TAG: 'next' } },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      "skipping @zgeoff/client@9.0.0-next.1234: next names @zgeoff/client@8.26.0-next.1300, a later run's build, so this run publishes none\n",
    stderr: '',
    npmCalls: ['npm view @zgeoff/client dist-tags --json'],
  });
});

test('it publishes none of a run when one package next tag holds a later run', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'client',
        name: '@kite/client',
        version: '9.0.0-next.11',
        nextTag: '9.0.0-next.12',
      },
      {
        folder: 'testing',
        name: '@kite/testing',
        version: '9.0.0-next.11',
        nextTag: '9.0.0-next.10',
      },
    ],
    { env: { DIST_TAG: 'next' } },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: [
      "skipping @kite/client@9.0.0-next.11: next names @kite/client@9.0.0-next.12, a later run's build, so this run publishes none",
      "skipping @kite/testing@9.0.0-next.11: next names @kite/client@9.0.0-next.12, a later run's build, so this run publishes none",
      '',
    ].join('\n'),
    stderr: '',
    npmCalls: ['npm view @kite/client dist-tags --json'],
  });
});

test('it publishes the rest of the run that the next tag names on a rerun', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'client',
        name: '@kite/client',
        version: '9.0.0-next.11',
        published: '9.0.0-next.11',
        nextTag: '9.0.0-next.11',
      },
      {
        folder: 'testing',
        name: '@kite/testing',
        version: '9.0.0-next.11',
        nextTag: '9.0.0-next.10',
      },
    ],
    { env: { DIST_TAG: 'next' } },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: 'skipping @kite/client@9.0.0-next.11: already published\n',
    stderr: '',
    npmCalls: [
      'npm view @kite/client dist-tags --json',
      'npm view @kite/testing dist-tags --json',
      'npm view @kite/client@9.0.0-next.11 version',
      'npm view @kite/testing@9.0.0-next.11 version',
      'npm view @kite/testing dist-tags --json',
      'npm publish <tarballs>/testing/testing.tgz --ignore-scripts --provenance --access public --tag next',
    ],
  });
});

test('it publishes a next build when the next tag holds an earlier run', async () => {
  const ctx = await setupTest(
    [
      {
        folder: 'client',
        name: '@zgeoff/client',
        version: '9.0.0-next.1234',
        nextTag: '9.0.0-next.999',
      },
    ],
    { env: { DIST_TAG: 'next' } },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/client dist-tags --json',
      'npm view @zgeoff/client@9.0.0-next.1234 version',
      'npm view @zgeoff/client dist-tags --json',
      'npm publish <tarballs>/client/client.tgz --ignore-scripts --provenance --access public --tag next',
    ],
  });
});

test.each(['9.0.0-next.1234', 'v2.0.0', '2.0.0+build.7'])(
  'it fails and never publishes %s under latest',
  async (version) => {
    const ctx = await setupTest([{ folder: 'client', name: '@zgeoff/client', version }]);
    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect({ ...result, npmCalls }).toStrictEqual({
      exitCode: 1,
      stdout: `::error::@zgeoff/client@${version}: only a plain x.y.z version goes out under latest; publish a -next build with DIST_TAG=next\n`,
      stderr: '',
      npmCalls: [],
    });
  },
);

test.each([{ tag: 'latest' }, { publishConfig: { tag: 'latest' } }])(
  'it fails and never publishes a next build whose package.json sets another dist-tag: %j',
  async (manifestFields) => {
    const ctx = await setupTest(
      [
        {
          folder: 'client',
          name: '@zgeoff/client',
          version: '9.0.0-next.1234',
          manifestFields,
        },
      ],
      { env: { DIST_TAG: 'next' } },
    );

    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect({ ...result, npmCalls }).toStrictEqual({
      exitCode: 1,
      stdout:
        "::error::@zgeoff/client@9.0.0-next.1234: the tarball's package.json sets a dist-tag other than next; pack it after stork next-versions\n",
      stderr: '',
      npmCalls: [
        'npm view @zgeoff/client dist-tags --json',
        'npm view @zgeoff/client@9.0.0-next.1234 version',
      ],
    });
  },
);

test('it fails and never publishes a next build when npm cannot read the dist-tags', async () => {
  const ctx = await setupTest(
    [{ folder: 'client', name: '@zgeoff/client', version: '9.0.0-next.1234' }],
    { env: { DIST_TAG: 'next' }, distTagsFail: true },
  );

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout:
      '::error::@zgeoff/client@9.0.0-next.1234: reading the dist-tags of @zgeoff/client failed, so the next tag could move back; rerun the job\n',
    stderr: '',
    npmCalls: ['npm view @zgeoff/client dist-tags --json'],
  });
});

test('it fails and publishes nothing when DIST_TAG is neither latest nor next', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
    env: { DIST_TAG: 'beta' },
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::DIST_TAG must be latest or next, not beta\n',
    stderr: '',
    npmCalls: [],
  });
});
