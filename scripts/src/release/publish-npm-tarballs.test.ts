import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStubBin, runBashScript } from '@zgeoff/testing/bin';
import type { StubAnswer, StubBin } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';

interface MockTarball {
  readonly folder: string;
  readonly name: string;
  readonly version: string;

  // What the packing job listed as the digest; unset: the digest of the file.
  readonly listedSHA256?: string;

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

async function setupTest(tarballs: readonly MockTarball[]) {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-publish-npm-tarballs-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');
  const downloaded = join(directory, 'tarballs');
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

  // Each npm call as one line, with the tarballs folder as <tarballs>.
  const readNPMCalls = (npm: StubBin) =>
    npm
      .readCalls()
      .map((call) => `npm ${call.argv.join(' ')}`.replaceAll(downloaded, '<tarballs>'));

  const run = (packedList: string = JSON.stringify(packed)) =>
    runBashScript({
      script: fileURLToPath(new URL('publish-npm-tarballs.sh', import.meta.url)),
      args: [],
      stubDirectory: stubs,
      tempDirectory: directory,
      commands: ['bash', 'cut', 'grep', 'gzip', 'jq', 'mktemp', 'rm', 'sha256sum', 'tar', 'tee'],
      env: {
        PACKED: packedList,
        TARBALLS: downloaded,
      },
    });

  return {
    run,
    stubNPM: (answers: readonly StubAnswer[]) => createStubBin(stubs, 'npm', { answers }),
    readNPMCalls,
  };
}

test('it publishes a tarball with no scripts and with provenance', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);

  const npm = ctx.stubNPM([
    { args: ['view', '@zgeoff/std@1.2.0', 'version'] },
    { args: ['view', '@zgeoff/std', 'version'], stdout: '1.1.0\n' },
    { args: ['publish'] },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm view @zgeoff/std version',
      'npm publish <tarballs>/std/std.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test.each(['9.0.0-rc.1', '9.0.0-beta.2', '1.0.0-alpha', '1.0.0-0.3.x-7'])(
  'it publishes the prerelease %s under the next tag',
  async (version) => {
    const ctx = await setupTest([{ folder: 'client', name: '@kite/client', version }]);

    const npm = ctx.stubNPM([
      { args: ['view', `@kite/client@${version}`, 'version'] },
      { args: ['view', '@kite/client', 'version'], stdout: '8.0.0\n' },
      { args: ['publish'] },
    ]);

    const result = await ctx.run();

    expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
      npmCalls: [
        `npm view @kite/client@${version} version`,
        'npm view @kite/client version',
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

  const npm = ctx.stubNPM([]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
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

    const npm = ctx.stubNPM([{ args: ['view', '@kite/client@9.0.0-rc.1', 'version'] }]);

    const result = await ctx.run();

    expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
      exitCode: 1,
      stdout:
        '::error::@kite/client@9.0.0-rc.1: its package.json sets tag or publishConfig.tag, which npm takes over --tag; remove it\n',
      stderr: '',
      npmCalls: ['npm view @kite/client@9.0.0-rc.1 version'],
    });
  },
);

test('it skips a version npm holds already', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);

  const npm = ctx.stubNPM([{ args: ['view', '@zgeoff/std@1.2.0', 'version'], stdout: '1.2.0\n' }]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 0,
    stdout: 'skipping @zgeoff/std@1.2.0: already published\n',
    stderr: '',
    npmCalls: ['npm view @zgeoff/std@1.2.0 version'],
  });
});

test('it never publishes a tarball whose SHA-256 differs from the list', async () => {
  const ctx = await setupTest([
    { folder: 'std', name: '@zgeoff/std', version: '1.2.0', listedSHA256: 'f'.repeat(64) },
    { folder: 'chex', name: '@zgeoff/chex', version: '2.0.0' },
  ]);

  const npm = ctx.stubNPM([
    { args: ['view', '@zgeoff/std@1.2.0', 'version'] },
    { args: ['view', '@zgeoff/chex@2.0.0', 'version'] },
    { args: ['view', '@zgeoff/chex', 'version'], stdout: '1.0.0\n' },
    { args: ['publish'] },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 1,
    stdout: `::error::@zgeoff/std@1.2.0: the tarball is missing or its SHA-256 is not ${'f'.repeat(64)}\n`,
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/std@1.2.0 version',
      'npm view @zgeoff/chex@2.0.0 version',
      'npm view @zgeoff/chex version',
      'npm publish <tarballs>/chex/chex.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes the rest after a publish fails on a 409 of its own, without a retry, then fails', async () => {
  const ctx = await setupTest([
    { folder: 'bad', name: '@zgeoff/bad', version: '1.0.0' },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const npm = ctx.stubNPM([
    { args: ['view', '@zgeoff/bad@1.0.0', 'version'] },
    { args: ['view', '@zgeoff/bad', 'version'], stdout: '0.9.0\n' },
    {
      args: ['publish'],
      exitCode: 1,
      stderr:
        'npm error code E409\nnpm error 409 Conflict - PUT https://registry.npmjs.org/@zgeoff%2fbad - (409) Conflict\n',
    },
    { args: ['view', '@zgeoff/good@2.0.0', 'version'] },
    { args: ['view', '@zgeoff/good', 'version'], stdout: '1.0.0\n' },
    { args: ['publish'] },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 1,
    stdout:
      'npm error code E409\nnpm error 409 Conflict - PUT https://registry.npmjs.org/@zgeoff%2fbad - (409) Conflict\n::error::@zgeoff/bad@1.0.0 failed to publish\n',
    stderr: '',
    npmCalls: [
      'npm view @zgeoff/bad@1.0.0 version',
      'npm view @zgeoff/bad version',
      'npm publish <tarballs>/bad/bad.tgz --ignore-scripts --provenance --access public',
      'npm view @zgeoff/good@2.0.0 version',
      'npm view @zgeoff/good version',
      'npm publish <tarballs>/good/good.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes once more after a sigstore 409 when the version did not land', async () => {
  const ctx = await setupTest([
    { folder: 'k8s', name: '@heynixie/pulumi-k8s', version: '0.215.0' },
  ]);

  const npm = ctx.stubNPM([
    { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'] },
    { args: ['view', '@heynixie/pulumi-k8s', 'version'], stdout: '0.214.0\n' },
    {
      args: ['publish'],
      exitCode: 1,
      stderr:
        'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n',
    },
    { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'] },
    { args: ['publish'], stdout: '+ @heynixie/pulumi-k8s@0.215.0\n' },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 0,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n::warning::@heynixie/pulumi-k8s@0.215.0 hit a sigstore 409 (TLOG_CREATE_ENTRY_ERROR); publishing it once more\n+ @heynixie/pulumi-k8s@0.215.0\n',
    stderr: '',
    npmCalls: [
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
      'npm view @heynixie/pulumi-k8s version',
      'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
      'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it publishes nothing more after a sigstore 409 when the version landed', async () => {
  const ctx = await setupTest([
    { folder: 'k8s', name: '@heynixie/pulumi-k8s', version: '0.215.0' },
  ]);

  const npm = ctx.stubNPM([
    { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'] },
    { args: ['view', '@heynixie/pulumi-k8s', 'version'], stdout: '0.214.0\n' },
    {
      args: ['publish'],
      exitCode: 1,
      stderr:
        'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n',
    },
    { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'], stdout: '0.215.0\n' },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 0,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n@heynixie/pulumi-k8s@0.215.0 landed on npm despite a sigstore 409 (TLOG_CREATE_ENTRY_ERROR)\n',
    stderr: '',
    npmCalls: [
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
      'npm view @heynixie/pulumi-k8s version',
      'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
    ],
  });
});

test('it publishes the rest after a second sigstore 409, then fails', async () => {
  const ctx = await setupTest([
    { folder: 'k8s', name: '@heynixie/pulumi-k8s', version: '0.215.0' },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const npm = ctx.stubNPM([
    { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'] },
    { args: ['view', '@heynixie/pulumi-k8s', 'version'], stdout: '0.214.0\n' },
    {
      args: ['publish'],
      exitCode: 1,
      stderr:
        'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n',
    },
    { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'] },
    {
      args: ['publish'],
      exitCode: 1,
      stderr:
        'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n',
    },
    { args: ['view', '@zgeoff/good@2.0.0', 'version'] },
    { args: ['view', '@zgeoff/good', 'version'], stdout: '1.0.0\n' },
    { args: ['publish'] },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 1,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n::warning::@heynixie/pulumi-k8s@0.215.0 hit a sigstore 409 (TLOG_CREATE_ENTRY_ERROR); publishing it once more\nnpm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n::error::@heynixie/pulumi-k8s@0.215.0 failed to publish\n',
    stderr: '',
    npmCalls: [
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
      'npm view @heynixie/pulumi-k8s version',
      'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
      'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
      'npm view @zgeoff/good@2.0.0 version',
      'npm view @zgeoff/good version',
      'npm publish <tarballs>/good/good.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test.each([
  [
    'a status other than 409',
    'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (503) upstream request failed\n',
  ],
  [
    'a 409 later in a 503 message',
    'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (503) upstream request failed (409)\n',
  ],
  [
    'a 409 in a notice',
    'npm notice 1B report(409).txt\nnpm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (503) upstream request failed\n',
  ],
  [
    'a 409 under an error code other than TLOG_CREATE_ENTRY_ERROR',
    'npm error code E409\nnpm error error creating tlog entry - (409) an equivalent entry already exists\n',
  ],
])(
  'it fails without a retry when the transparency log refuses with %s',
  async (_case, publishOutput) => {
    const ctx = await setupTest([
      { folder: 'k8s', name: '@heynixie/pulumi-k8s', version: '0.215.0' },
    ]);

    const npm = ctx.stubNPM([
      { args: ['view', '@heynixie/pulumi-k8s@0.215.0', 'version'] },
      { args: ['view', '@heynixie/pulumi-k8s', 'version'], stdout: '0.214.0\n' },
      { args: ['publish'], exitCode: 1, stderr: publishOutput },
    ]);

    const result = await ctx.run();

    expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
      exitCode: 1,
      stdout: `${publishOutput}::error::@heynixie/pulumi-k8s@0.215.0 failed to publish\n`,
      stderr: '',
      npmCalls: [
        'npm view @heynixie/pulumi-k8s@0.215.0 version',
        'npm view @heynixie/pulumi-k8s version',
        'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
      ],
    });
  },
);

test('it fails and publishes nothing when the list is not JSON', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);

  const npm = ctx.stubNPM([]);

  const result = await ctx.run('not-json');

  expect({ exitCode: result.exitCode, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: expect.toBePositive(),
    npmCalls: [],
  });
});

test('it warns and never publishes a package that npm does not hold yet', async () => {
  const ctx = await setupTest([{ folder: 'client', name: '@kite/client', version: '0.1.0' }]);

  const npm = ctx.stubNPM([
    { args: ['view', '@kite/client@0.1.0', 'version'] },
    { args: ['view', '@kite/client', 'version'], exitCode: 1, stderr: 'npm error code E404\n' },
  ]);

  const result = await ctx.run();

  expect({ ...result, npmCalls: ctx.readNPMCalls(npm) }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::@kite/client is not on npm yet, and trusted publishing cannot create a package; publish its first version by hand\n',
    stderr: '',
    npmCalls: ['npm view @kite/client@0.1.0 version', 'npm view @kite/client version'],
  });
});
