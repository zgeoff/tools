import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBashScript } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';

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

  // release-please-config.json at the run's commit; unset: the commit has no such file.
  readonly releaseConfig?: { readonly text: string };

  // The tags query fails.
  readonly tagsFail?: boolean;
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
        .map((nodes) =>
          JSON.stringify({
            data: { repository: { object: options.releaseConfig ?? null, refs: { nodes } } },
          }),
        )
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

    const tarExit = await Bun.spawn([
      'tar',
      '-czf',
      join(downloaded, file),
      '-C',
      source,
      'package',
    ]).exited;

    invariant(tarExit === 0, `tar exited ${String(tarExit)}`);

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
      tempDirectory: directory,
      commands: [
        'basename',
        'bash',
        'cat',
        'cut',
        'dirname',
        'grep',
        'gzip',
        'jq',
        'sha256sum',
        'tar',
      ],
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

test.each(['9.0.0-rc.1', '9.0.0-beta.2', '1.0.0-alpha', '1.0.0-0.3.x-7'])(
  'it publishes the prerelease %s under the next tag',
  async (version) => {
    const ctx = await setupTest([{ folder: 'client', name: '@kite/client', version }]);
    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect({ ...result, npmCalls }).toStrictEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
      npmCalls: [
        `npm view @kite/client@${version} version`,
        'npm publish <tarballs>/client/client.tgz --ignore-scripts --provenance --access public --tag next',
      ],
    });
  },
);

test.each([
  '9.0.0+build.7',
  'v9.0.0',
  '9.0',
  '09.0.0',
  '9.0.0-rc.01',
  '9.0.0-',
  '9.0.0-rc..1',
  '9.0.0-rc\n',
])('it fails and never publishes the version %s', async (version) => {
  const ctx = await setupTest([{ folder: 'client', name: '@kite/client', version }]);
  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@kite/client@${version.trimEnd()}: only an x.y.z or x.y.z-<prerelease> SemVer version goes to npm\n`,
    stderr: '',
    npmCalls: [],
  });
});

test.each([
  ['tag', { tag: 'latest' }],
  ['publishConfig.tag', { publishConfig: { access: 'public', tag: 'beta' } }],
])(
  'it fails and never publishes a tarball whose package.json sets %s',
  async (_field, manifestFields) => {
    const ctx = await setupTest([
      { folder: 'client', name: '@kite/client', version: '9.0.0-rc.1', manifestFields },
    ]);

    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect({ ...result, npmCalls }).toStrictEqual({
      exitCode: 1,
      stdout:
        '::error::@kite/client@9.0.0-rc.1: its package.json sets tag or publishConfig.tag, which npm takes over --tag; remove it\n',
      stderr: '',
      npmCalls: ['npm view @kite/client@9.0.0-rc.1 version'],
    });
  },
);

test.each(['v9.0.0-rc-1.2.0', 'v11.2.0', 'v1.2.0.1', '1.2.0'])(
  'it never publishes 1.2.0 when the only tag at the run commit is %s',
  async (tag) => {
    const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
      tagPages: [[{ name: tag, target: { oid: 'a'.repeat(40) } }]],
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
  },
);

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

test.each([
  ['@kite/tail@1.0.0', '@kite/kite', '@kite/tail'],
  ['tail@1.0.0', '@kite/kite', '@kite/tail'],
  ['tail-v1.0.0', '@kite/kite', '@kite/tail'],
  ['kite-tail@1.0.0', '@kite/tail', '@kite/kite-tail'],
  ['kite-tail-v1.0.0', '@kite/tail', '@kite/kite-tail'],
])(
  'it never publishes the package that the tag %s does not name at the same version',
  async (tag, untagged, tagged) => {
    const ctx = await setupTest(
      [
        { folder: 'untagged', name: untagged, version: '1.0.0' },
        { folder: 'tagged', name: tagged, version: '1.0.0' },
      ],
      { tagPages: [[{ name: tag, target: { oid: 'a'.repeat(40) } }]] },
    );

    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect(result).toStrictEqual({
      exitCode: 0,
      stdout: `::warning::${untagged}@1.0.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n`,
      stderr: '',
    });

    expect(npmCalls).toStrictEqual([
      `npm view ${untagged}@1.0.0 version`,
      `npm view ${tagged}@1.0.0 version`,
      'npm publish <tarballs>/tagged/tagged.tgz --ignore-scripts --provenance --access public',
    ]);
  },
);

test.each([
  [
    '@kite/app@3.0.0',
    {
      'include-v-in-tag': false,
      'tag-separator': '@',
      packages: {
        '.': {
          component: '@kite/app',
          'extra-files': [
            { type: 'json', path: 'packages/client/package.json', jsonpath: '$.version' },
          ],
        },
      },
    },
  ],
  ['line-v3.0.0', { packages: { 'packages/client': { component: 'line' } } }],
  ['client-v3.0.0', { packages: { '.': { component: 'app' }, 'packages/client': {} } }],
  [
    'client@3.0.0',
    { 'include-v-in-tag': false, 'tag-separator': '@', packages: { 'packages/client': {} } },
  ],
  ['v3.0.0', { 'include-component-in-tag': false, packages: { '.': {} } }],
  ['v3.0.0', { packages: { '.': { 'include-component-in-tag': false } } }],
  [
    'app-v3.0.0',
    { packages: { apps: { component: 'app', 'extra-files': ['/packages/client/package.json'] } } },
  ],
  ['sdk-v3.0.0', { component: 'sdk', packages: { 'packages/client': {} } }],
  ['sdk-v3.0.0', { packages: { 'packages/client': { 'package-name': '@kitex/sdk' } } }],
])('it publishes when %s is the tag of the release that holds the package', async (tag, config) => {
  const ctx = await setupTest([{ folder: 'client', name: '@kitex/client', version: '3.0.0' }], {
    releaseConfig: { text: JSON.stringify(config) },
    tagPages: [[{ name: tag, target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(npmCalls).toStrictEqual([
    'npm view @kitex/client@3.0.0 version',
    'npm publish <tarballs>/client/client.tgz --ignore-scripts --provenance --access public',
  ]);
});

test.each([
  [
    'app-v3.0.0',
    'the root release',
    { packages: { '.': { component: 'app' }, 'packages/client': {} } },
  ],
  [
    'app-v3.0.0',
    'a root release that does not list the package',
    { packages: { '.': { component: 'app' } } },
  ],
  [
    'site-v3.0.0',
    'a private package',
    { packages: { 'packages/site': {}, 'packages/client': {} } },
  ],
  [
    'client-v3.0.0',
    'another release with the same name',
    { packages: { 'packages/other': { component: 'client' } } },
  ],
  ['client@3.0.0', 'a shape the config does not write', { packages: { 'packages/client': {} } }],
  ['v3.0.0', 'no component', { packages: { 'packages/client': {} } }],
  [
    'v3.0.0',
    'one of several releases',
    { packages: { '.': { 'include-component-in-tag': false }, 'packages/client': {} } },
  ],
  [
    'app-v3.0.0',
    'a release that sets another field of the package',
    {
      packages: {
        '.': {
          component: 'app',
          'extra-files': [
            { type: 'json', path: 'packages/client/package.json', jsonpath: '$.config.api' },
          ],
        },
      },
    },
  ],
])('it never publishes under the tag %s of %s', async (tag, _release, config) => {
  const ctx = await setupTest([{ folder: 'client', name: '@kitex/client', version: '3.0.0' }], {
    releaseConfig: { text: JSON.stringify(config) },
    tagPages: [[{ name: tag, target: { oid: 'a'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      "::warning::@kitex/client@3.0.0: no release tag for it points at aaaaaaa, so this run's tarball is not that release; not publishing\n",
    stderr: '',
  });

  expect(npmCalls).toStrictEqual(['npm view @kitex/client@3.0.0 version']);
});

test.each(['{', 'null', '[]'])(
  'it fails and makes no npm call when release-please-config.json holds %s',
  async (text) => {
    const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }], {
      releaseConfig: { text },
    });

    const result = await ctx.run();
    const npmCalls = await ctx.readCalls();

    expect(result).toStrictEqual({
      exitCode: 1,
      stdout: '::error::reading release-please-config.json of zgeoff/example at aaaaaaa failed\n',
      stderr: '',
    });

    expect(npmCalls).toStrictEqual([]);
  },
);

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
