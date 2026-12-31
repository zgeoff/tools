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

  // npm holds no version of the package.
  readonly isNewToNPM?: boolean;

  // A name whose npm publish fails.
  readonly failsToPublish?: boolean;

  // How many of its npm publish runs fail with TLOG_CREATE_ENTRY_ERROR, sigstore's 409 or the
  // status in tlogStatus.
  readonly tlogConflicts?: number;

  // The HTTP status of its TLOG_CREATE_ENTRY_ERROR; unset: 409.
  readonly tlogStatus?: number;

  // Its version lands on npm even though its publish fails with the 409.
  readonly landsDespiteConflict?: boolean;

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
  // The stand-in npm answers `view` from the published list and fails `publish` for a failing file.
  // A file listed in tlog fails that many publish runs with TLOG_CREATE_ENTRY_ERROR and its status;
  // one listed in lands joins the published list when it does.
  const npmStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "npm $*" >> "$dir/calls.log"
case "$1" in
  view)
    if grep -qxF "$2" "$dir/unknown"; then echo "npm error code E404" >&2; exit 1; fi
    grep -F "$2=" "$dir/published" | cut -d= -f2 ;;
  publish)
    file=$(basename "$2")
    entry=$(grep -F "$file=" "$dir/tlog" | cut -d= -f2)
    left=\${entry% *}
    if [ -n "$left" ] && [ "$left" -gt 0 ]; then
      grep -vF "$file=" "$dir/tlog" > "$dir/tlog.next"
      echo "$file=$((left - 1)) \${entry#* }" >> "$dir/tlog.next"
      cat "$dir/tlog.next" > "$dir/tlog"
      grep -F "$file " "$dir/lands" | cut -d' ' -f2 >> "$dir/published"
      echo "npm error code TLOG_CREATE_ENTRY_ERROR" >&2
      echo "npm error error creating tlog entry - (\${entry#* }) sigstore said no" >&2
      exit 1
    fi
    ! grep -qxF "$file" "$dir/failing" ;;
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
    join(stubs, 'unknown'),
    tarballs
      .filter((tarball) => tarball.isNewToNPM === true)
      .map((tarball) => `${tarball.name}\n`)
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
    join(stubs, 'tlog'),
    tarballs
      .filter((tarball) => tarball.tlogConflicts !== undefined)
      .map(
        (tarball) =>
          `${tarball.folder}.tgz=${String(tarball.tlogConflicts)} ${String(tarball.tlogStatus ?? 409)}\n`,
      )
      .join(''),
  );

  await writeFile(
    join(stubs, 'lands'),
    tarballs
      .filter((tarball) => tarball.landsDespiteConflict === true)
      .map(
        (tarball) =>
          `${tarball.folder}.tgz ${tarball.name}@${tarball.version}=${tarball.version}\n`,
      )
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
        'mktemp',
        'rm',
        'sha256sum',
        'tar',
        'tee',
      ],
      env: {
        PACKED: packedList,
        TARBALLS: downloaded,
      },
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
    'npm view @zgeoff/std version',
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

test('it publishes the rest after one package fails with another error, without a retry, then fails', async () => {
  const ctx = await setupTest([
    { folder: 'bad', name: '@zgeoff/bad', version: '1.0.0', failsToPublish: true },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::@zgeoff/bad@1.0.0 failed to publish\n',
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
    { folder: 'k8s', name: '@heynixie/pulumi-k8s', version: '0.215.0', tlogConflicts: 1 },
  ]);

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) sigstore said no\n::warning::@heynixie/pulumi-k8s@0.215.0 hit a sigstore 409 (TLOG_CREATE_ENTRY_ERROR); publishing it once more\n',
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
    {
      folder: 'k8s',
      name: '@heynixie/pulumi-k8s',
      version: '0.215.0',
      tlogConflicts: 1,
      landsDespiteConflict: true,
    },
  ]);

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) sigstore said no\n@heynixie/pulumi-k8s@0.215.0 landed on npm despite a sigstore 409 (TLOG_CREATE_ENTRY_ERROR)\n',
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
    { folder: 'k8s', name: '@heynixie/pulumi-k8s', version: '0.215.0', tlogConflicts: 2 },
    { folder: 'good', name: '@zgeoff/good', version: '2.0.0' },
  ]);

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) sigstore said no\n::warning::@heynixie/pulumi-k8s@0.215.0 hit a sigstore 409 (TLOG_CREATE_ENTRY_ERROR); publishing it once more\nnpm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (409) sigstore said no\n::error::@heynixie/pulumi-k8s@0.215.0 failed to publish\n',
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

test('it fails without a retry when the transparency log refuses with a status other than 409', async () => {
  const ctx = await setupTest([
    {
      folder: 'k8s',
      name: '@heynixie/pulumi-k8s',
      version: '0.215.0',
      tlogConflicts: 1,
      tlogStatus: 503,
    },
  ]);

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 1,
    stdout:
      'npm error code TLOG_CREATE_ENTRY_ERROR\nnpm error error creating tlog entry - (503) sigstore said no\n::error::@heynixie/pulumi-k8s@0.215.0 failed to publish\n',
    stderr: '',
    npmCalls: [
      'npm view @heynixie/pulumi-k8s@0.215.0 version',
      'npm view @heynixie/pulumi-k8s version',
      'npm publish <tarballs>/k8s/k8s.tgz --ignore-scripts --provenance --access public',
    ],
  });
});

test('it fails and publishes nothing when the list is not JSON', async () => {
  const ctx = await setupTest([{ folder: 'std', name: '@zgeoff/std', version: '1.2.0' }]);
  const result = await ctx.run('not-json');

  expect(result.exitCode).not.toBe(0);

  const calls = await ctx.readCalls();

  expect(calls).toStrictEqual([]);
});

test('it warns and never publishes a package that npm does not hold yet', async () => {
  const ctx = await setupTest([
    { folder: 'client', name: '@kite/client', version: '0.1.0', isNewToNPM: true },
  ]);

  const result = await ctx.run();
  const npmCalls = await ctx.readCalls();

  expect({ ...result, npmCalls }).toStrictEqual({
    exitCode: 0,
    stdout:
      '::warning::@kite/client is not on npm yet, and trusted publishing cannot create a package; publish its first version by hand\n',
    stderr: '',
    npmCalls: ['npm view @kite/client@0.1.0 version', 'npm view @kite/client version'],
  });
});
