import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStubBin } from '@zgeoff/testing/bin';
import type { StubAnswer, StubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { runBashScript } from '../test-utils/run-bash-script.ts';

interface TagNode {
  readonly name: string;
  readonly target: { readonly oid: string; readonly target?: unknown };
}

function setupTest() {
  const directory = createTempDir('attach-release-assets').path;
  const stubDirectory = join(directory, 'stubs');
  const assets = join(directory, 'assets');
  const output = join(directory, 'github-output');

  mkdirSync(stubDirectory);
  mkdirSync(assets);
  writeFileSync(output, '');

  const writeFile = (name: string, content: string): void => {
    writeFileSync(join(assets, name), content);
  };

  // Writes SHA256SUMS as given, and returns its SHA-256.
  const writeSums = (text: string): string => {
    writeFile('SHA256SUMS', text);

    return new Bun.CryptoHasher('sha256').update(text).digest('hex');
  };

  // Writes each file and a well-formed SHA256SUMS that lists the named ones, in that order; unset:
  // all of them. Returns the SHA-256 of SHA256SUMS.
  const writeAssets = (files: Readonly<Record<string, string>>, listed?: readonly string[]) => {
    for (const [name, content] of Object.entries(files)) {
      writeFile(name, content);
    }

    const rows = (listed ?? Object.keys(files)).map(
      (name) =>
        `${new Bun.CryptoHasher('sha256').update(files[name] ?? '').digest('hex')}  ${name}\n`,
    );

    return writeSums(rows.join(''));
  };

  const run = (sumsSHA256: string, env: Readonly<Record<string, string>> = {}) =>
    runBashScript({
      script: fileURLToPath(new URL('attach-release-assets.sh', import.meta.url)),
      args: [],
      stubDirectory,
      env: {
        ASSETS: assets,
        SUMS_SHA256: sumsSHA256,
        TAG_MATCH: 'v*',
        TAG: '',
        REPOSITORY: 'zgeoff/example',
        SHA: 'a'.repeat(40),
        GH_TOKEN: 'token',
        GITHUB_OUTPUT: output,
        ...env,
      },
    });

  return {
    sha256: (content: string): string =>
      new Bun.CryptoHasher('sha256').update(content).digest('hex'),
    writeFile,
    writeSums,
    writeAssets,
    run,
    stubGH: (answers: readonly StubAnswer[]) => createStubBin(stubDirectory, 'gh', { answers }),

    // The stdout of the tags query, one JSON document per page.
    tagsOutput: (pages: readonly (readonly TagNode[])[]): string =>
      pages
        .map((nodes) => JSON.stringify({ data: { repository: { refs: { nodes } } } }))
        .join('\n'),

    releaseOutput: (held: readonly { name: string; digest: string }[]): string =>
      JSON.stringify({ assets: held }),

    // Each upload as `<tag> <file name>`.
    readUploads: (gh: StubBin) =>
      gh
        .readCalls()
        .filter((call) => call.argv[0] === 'release' && call.argv[1] === 'upload')
        .map((call) => `${call.argv[2]} ${call.argv[3]?.replace('./', '')}`),

    readOutput: () => readFileSync(output, 'utf8'),
  };
}

test('it uploads each missing file in list order, then SHA256SUMS, and outputs the tag', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', 'app-macos': 'macos build\n' });

  const gh = ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([[{ name: 'v1.4.0', target: { oid: 'a'.repeat(40) } }]]),
    },
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums);

  expect({ ...result, output: ctx.readOutput(), uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    output: 'tag=v1.4.0\nversion=1.4.0\n',
    uploads: ['v1.4.0 app-linux', 'v1.4.0 app-macos', 'v1.4.0 SHA256SUMS'],
  });
});

test('it uploads from the assets folder and never replaces an asset', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  await ctx.run(sums, { TAG: 'v1.4.0' });

  const uploads = gh
    .readCalls()
    .filter((call) => call.argv[1] === 'upload')
    .map((call) => ({ argv: call.argv, cwd: call.cwd }));

  expect(uploads).toStrictEqual([
    {
      argv: ['release', 'upload', 'v1.4.0', './app-linux', '--repo', 'zgeoff/example'],
      cwd: expect.stringContaining('assets'),
    },
    {
      argv: ['release', 'upload', 'v1.4.0', './SHA256SUMS', '--repo', 'zgeoff/example'],
      cwd: expect.stringContaining('assets'),
    },
  ]);
});

test('it fails and uploads nothing when SHA256SUMS differs from the output of the building job', async () => {
  const ctx = setupTest();

  ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([]);

  const result = await ctx.run('f'.repeat(64));

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: `::error::the SHA-256 of SHA256SUMS is not ${'f'.repeat(64)}, the one that the building job output\n`,
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing when a file fails its checksum', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', 'app-macos': 'macos build\n' });

  ctx.writeFile('app-macos', 'tampered\n');

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::a file in'),
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing when the folder holds a file that SHA256SUMS does not list', async () => {
  const ctx = setupTest();

  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', extra: 'unlisted\n' }, [
    'app-linux',
  ]);

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::extra is in'),
    stderr: '',
    calls: [],
  });
});

test('it fails when the folder holds an unlisted file whose name starts with two dots', async () => {
  const ctx = setupTest();

  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', '..hidden': 'unlisted\n' }, [
    'app-linux',
  ]);

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::..hidden is in'),
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing when SHA256SUMS lists a file the folder lacks', async () => {
  const ctx = setupTest();

  const sums = ctx.writeSums(
    `${ctx.sha256('linux build\n')}  app-linux\n${ctx.sha256('macos build\n')}  app-macos\n`,
  );

  ctx.writeFile('app-linux', 'linux build\n');

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::a file in'),
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing on a malformed row after a valid one', async () => {
  const ctx = setupTest();
  const row = `${ctx.sha256('linux build\n')}  app-linux\n`;
  const sums = ctx.writeSums(`${row}not a row\n`);

  ctx.writeFile('app-linux', 'linux build\n');

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining(`::error::SHA256SUMS holds the row 'not a row'`),
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing on a row that ends in a carriage return', async () => {
  const ctx = setupTest();
  const sums = ctx.writeSums(`${ctx.sha256('linux build\n')}  app-linux\r\n`);

  ctx.writeFile('app-linux', 'linux build\n');

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ exitCode: result.exitCode, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    calls: [],
  });
});

test('it reads a last row that lacks its newline, as sha256sum does', async () => {
  const ctx = setupTest();
  const sums = ctx.writeSums(`${ctx.sha256('linux build\n')}  app-linux`);

  ctx.writeFile('app-linux', 'linux build\n');

  const gh = ctx.stubGH([
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.4.0' });

  expect({ exitCode: result.exitCode, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 0,
    uploads: ['v1.4.0 app-linux', 'v1.4.0 SHA256SUMS'],
  });
});

test('it fails and uploads nothing on a row that holds a NUL byte', async () => {
  const ctx = setupTest();
  const sums = ctx.writeSums(`${ctx.sha256('linux build\n')}  app-linux\0\n`);

  ctx.writeFile('app-linux', 'linux build\n');

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::SHA256SUMS holds a NUL byte'),
    stderr: '',
    calls: [],
  });
});

test.each(['app linux.zip', 'app#preview.zip', 'app@linux', 'a:b', '.app.zip', 'app.zip.'])(
  'it fails and uploads nothing when SHA256SUMS lists %p, which GitHub would rename',
  async (name) => {
    const ctx = setupTest();
    const sums = ctx.writeAssets({ [name]: 'build\n' });
    const gh = ctx.stubGH([]);

    const result = await ctx.run(sums);

    expect({ exitCode: result.exitCode, calls: gh.readCalls() }).toStrictEqual({
      exitCode: 1,
      calls: [],
    });
  },
);

test('it fails and uploads nothing when SHA256SUMS lists a file twice', async () => {
  const ctx = setupTest();
  const row = `${ctx.sha256('linux build\n')}  app-linux\n`;
  const sums = ctx.writeSums(`${row}${row}`);

  ctx.writeFile('app-linux', 'linux build\n');

  const gh = ctx.stubGH([]);

  const result = await ctx.run(sums);

  expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::SHA256SUMS lists app-linux twice\n',
    stderr: '',
    calls: [],
  });
});

test('it fails when a required variable is unset', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const result = await ctx.run(sums, { REPOSITORY: '', SHA: '' });

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::REPOSITORY SHA must be set\n',
    stderr: '',
  });
});

test('it warns, uploads nothing and outputs nothing when no matching tag is at the commit', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([[{ name: 'v1.4.0', target: { oid: 'b'.repeat(40) } }]]),
    },
  ]);

  const result = await ctx.run(sums);

  expect({ ...result, output: ctx.readOutput(), uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::no release tag matching v* points at aaaaaaa, so this run's files are not that release; not attaching\n`,
    stderr: '',
    output: 'tag=\nversion=\n',
    uploads: [],
  });
});

test('it ignores a tag at the commit that does not match the glob', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([
        [
          { name: 'sync-v33', target: { oid: 'a'.repeat(40) } },
          { name: 'v1.4.0', target: { oid: 'a'.repeat(40) } },
        ],
      ]),
    },
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums);

  expect({
    exitCode: result.exitCode,
    output: ctx.readOutput(),
    uploads: ctx.readUploads(gh),
  }).toStrictEqual({
    exitCode: 0,
    output: 'tag=v1.4.0\nversion=1.4.0\n',
    uploads: ['v1.4.0 app-linux', 'v1.4.0 SHA256SUMS'],
  });
});

test('it fails and uploads nothing when two matching tags are at the commit', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([
        [
          { name: 'v1.4.0', target: { oid: 'a'.repeat(40) } },
          { name: 'v1.4.1', target: { oid: 'a'.repeat(40) } },
        ],
      ]),
    },
  ]);

  const result = await ctx.run(sums);

  expect({ ...result, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 1,
    stdout: `::error::more than one release tag matching v* points at aaaaaaa: v1.4.0 v1.4.1\n`,
    stderr: '',
    uploads: [],
  });
});

test.each([
  ['one tag object', { oid: 'd'.repeat(40), target: { oid: 'a'.repeat(40) } }],
  [
    'two tag objects',
    { oid: 'd'.repeat(40), target: { oid: 'e'.repeat(40), target: { oid: 'a'.repeat(40) } } },
  ],
])('it attaches to a tag that points at the commit through %s', async (_label, target) => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    { args: ['api', 'graphql'], stdout: ctx.tagsOutput([[{ name: 'v1.4.0', target }]]) },
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums);

  expect({ exitCode: result.exitCode, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 0,
    uploads: ['v1.4.0 app-linux', 'v1.4.0 SHA256SUMS'],
  });
});

test('it finds the tag on the second page of tags', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([
        [{ name: 'sync-v33', target: { oid: 'a'.repeat(40) } }],
        [{ name: 'v1.4.0', target: { oid: 'a'.repeat(40) } }],
      ]),
    },
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums);

  expect({ exitCode: result.exitCode, output: ctx.readOutput() }).toStrictEqual({
    exitCode: 0,
    output: 'tag=v1.4.0\nversion=1.4.0\n',
  });
});

test('it fails and uploads nothing when the tags cannot be read', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });
  const gh = ctx.stubGH([{ args: ['api', 'graphql'], exitCode: 1 }]);

  const result = await ctx.run(sums);

  expect({ ...result, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::reading the tags of zgeoff/example failed\n',
    stderr: '',
    uploads: [],
  });
});

test('it attaches to the named release with a warning, without reading the tags', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.3.0' });

  expect({
    ...result,
    calls: gh.readCalls().map((call) => call.argv),
    output: ctx.readOutput(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::attaching to v1.3.0 without checking that its tag points at aaaaaaa\n`,
    stderr: '',
    calls: [
      ['release', 'view', 'v1.3.0', '--repo', 'zgeoff/example', '--json', 'assets'],
      ['release', 'upload', 'v1.3.0', './app-linux', '--repo', 'zgeoff/example'],
      ['release', 'upload', 'v1.3.0', './SHA256SUMS', '--repo', 'zgeoff/example'],
    ],
    output: 'tag=v1.3.0\nversion=1.3.0\n',
  });
});

test.each(['-v1.2.3', '--repo=other'])(
  'it fails before reading the release when the named tag is %p, which gh reads as a flag',
  async (tag) => {
    const ctx = setupTest();
    const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });
    const gh = ctx.stubGH([]);

    const result = await ctx.run(sums, { TAG: tag });

    expect({ ...result, calls: gh.readCalls() }).toStrictEqual({
      exitCode: 1,
      stdout: `::warning::attaching to ${tag} without checking that its tag points at aaaaaaa\n::error::the tag ${tag} starts with "-", which gh reads as a flag\n`,
      stderr: '',
      calls: [],
    });
  },
);

test('it uploads only the missing files, then SHA256SUMS last', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', 'app-macos': 'macos build\n' });

  const gh = ctx.stubGH([
    {
      args: ['release', 'view'],
      stdout: ctx.releaseOutput([
        { name: 'app-linux', digest: `sha256:${ctx.sha256('linux build\n')}` },
      ]),
    },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.4.0' });

  expect({ exitCode: result.exitCode, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 0,
    uploads: ['v1.4.0 app-macos', 'v1.4.0 SHA256SUMS'],
  });
});

test('it skips an asset that the release holds with the same digest, and says so', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    {
      args: ['release', 'view'],
      stdout: ctx.releaseOutput([
        { name: 'app-linux', digest: `sha256:${ctx.sha256('linux build\n')}` },
        { name: 'SHA256SUMS', digest: `sha256:${sums}` },
      ]),
    },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.4.0' });

  expect({ ...result, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::attaching to v1.4.0 without checking that its tag points at aaaaaaa\nskipping app-linux: the release holds it already\nskipping SHA256SUMS: the release holds it already\n`,
    stderr: '',
    uploads: [],
  });
});

test('it fails on an asset with another digest, uploads the other files, and never uploads SHA256SUMS', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', 'app-macos': 'macos build\n' });

  const gh = ctx.stubGH([
    {
      args: ['release', 'view'],
      stdout: ctx.releaseOutput([{ name: 'app-linux', digest: `sha256:${'0'.repeat(64)}` }]),
    },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.4.0' });

  expect({ ...result, uploads: ctx.readUploads(gh), output: ctx.readOutput() }).toStrictEqual({
    exitCode: 1,
    stdout:
      '::warning::attaching to v1.4.0 without checking that its tag points at aaaaaaa\n::error::the release v1.4.0 already holds a different app-linux, and this job replaces none\n::error::not uploading SHA256SUMS, since the release lacks a file it lists\n',
    stderr: '',
    uploads: ['v1.4.0 app-macos'],
    output: '',
  });
});

test('it fails on an asset with no digest', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n', 'app-macos': 'macos build\n' });

  const gh = ctx.stubGH([
    { args: ['release', 'view'], stdout: ctx.releaseOutput([{ name: 'app-macos', digest: '' }]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.4.0' });

  expect({ exitCode: result.exitCode, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 1,
    uploads: ['v1.4.0 app-linux'],
  });
});

test('it fails and never uploads SHA256SUMS when an upload fails', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'], exitCode: 1 },
  ]);

  const result = await ctx.run(sums, { TAG: 'v1.4.0' });

  expect({ ...result, uploads: ctx.readUploads(gh), output: ctx.readOutput() }).toStrictEqual({
    exitCode: 1,
    stdout:
      '::warning::attaching to v1.4.0 without checking that its tag points at aaaaaaa\n::error::uploading app-linux to v1.4.0 failed\n::error::not uploading SHA256SUMS, since the release lacks a file it lists\n',
    stderr: '',
    uploads: ['v1.4.0 app-linux'],
    output: '',
  });
});

test('it fails and uploads nothing when the release is missing', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([[{ name: 'v1.4.0', target: { oid: 'a'.repeat(40) } }]]),
    },
    { args: ['release', 'view'], exitCode: 1 },
  ]);

  const result = await ctx.run(sums);

  expect({ ...result, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::reading the release v1.4.0 of zgeoff/example failed\n',
    stderr: '',
    uploads: [],
  });
});

test('it outputs the pre-release version of a scoped tag', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([
        [{ name: '@scope/cli@2.0.1-rc.1', target: { oid: 'a'.repeat(40) } }],
      ]),
    },
    { args: ['release', 'view'], stdout: ctx.releaseOutput([]) },
    { args: ['release', 'upload'] },
  ]);

  const result = await ctx.run(sums, { TAG_MATCH: '@scope/cli@*' });

  expect({ exitCode: result.exitCode, output: ctx.readOutput() }).toStrictEqual({
    exitCode: 0,
    output: 'tag=@scope/cli@2.0.1-rc.1\nversion=2.0.1-rc.1\n',
  });
});

test('it fails and uploads nothing when the tag names no version', async () => {
  const ctx = setupTest();
  const sums = ctx.writeAssets({ 'app-linux': 'linux build\n' });

  const gh = ctx.stubGH([
    {
      args: ['api', 'graphql'],
      stdout: ctx.tagsOutput([[{ name: 'v1.4', target: { oid: 'a'.repeat(40) } }]]),
    },
  ]);

  const result = await ctx.run(sums);

  expect({ ...result, uploads: ctx.readUploads(gh) }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::the tag v1.4 ends in no MAJOR.MINOR.PATCH version\n',
    stderr: '',
    uploads: [],
  });
});
