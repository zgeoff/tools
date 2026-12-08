import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { runBashScript } from '../test-utils/run-bash-script.ts';

interface TagNode {
  readonly name: string;
  readonly target: { readonly oid: string; readonly target?: { readonly oid: string } };
}

interface HeldAsset {
  readonly name: string;

  // The digest the release reports; unset: the digest of the file with that name.
  readonly digest?: string;
}

interface RunOptions {
  // The files the folder holds, by name; SHA256SUMS is written from `listed`.
  readonly files?: Readonly<Record<string, string>>;

  // The names SHA256SUMS lists, in order; unset: every file.
  readonly listed?: readonly string[];

  // The digest the building job output; unset: the digest of SHA256SUMS.
  readonly sumsSHA256?: string;

  // The content that replaces a listed file's after SHA256SUMS was written.
  readonly changed?: Readonly<Record<string, string>>;

  // The assets the release holds already.
  readonly held?: readonly HeldAsset[];

  // The pages the tags query returns; unset: one page with the tag `v1.4.0` at the commit.
  readonly tagPages?: readonly (readonly TagNode[])[];
  readonly tagsFail?: boolean;
  readonly releaseMissing?: boolean;
  readonly env?: Readonly<Record<string, string>>;
}

async function setupTest(options: RunOptions = {}) {
  // The stand-in gh answers the tags query and the release read from files, and logs the rest.
  const ghStub = `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "gh $*" >> "$dir/gh-calls.log"
case "$1 $2" in
  "api graphql")
    [ "$(cat "$dir/tags-fail")" != true ] || exit 1
    cat "$dir/tags-answer" ;;
  "release view")
    [ "$(cat "$dir/release-missing")" != true ] || exit 1
    cat "$dir/release-answer" ;;
esac
`;

  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-attach-release-assets-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');
  const assets = join(directory, 'assets');
  const output = join(directory, 'github-output');

  await mkdir(stubs);
  await mkdir(assets);
  await writeFile(join(stubs, 'gh'), ghStub);
  await chmod(join(stubs, 'gh'), 0o755);
  await writeFile(join(stubs, 'gh-calls.log'), '');
  await writeFile(join(stubs, 'tags-fail'), String(options.tagsFail === true));
  await writeFile(join(stubs, 'release-missing'), String(options.releaseMissing === true));
  await writeFile(output, '');

  const files = options.files ?? { 'app-linux': 'linux build\n', 'app-macos': 'macos build\n' };
  const listed = options.listed ?? Object.keys(files);
  const digests: Record<string, string> = {};

  for (const [name, content] of Object.entries(files)) {
    digests[name] = new Bun.CryptoHasher('sha256').update(content).digest('hex');
  }

  const sums = listed.map((name) => `${digests[name] ?? 'e'.repeat(64)}  ${name}\n`).join('');

  digests['SHA256SUMS'] = new Bun.CryptoHasher('sha256').update(sums).digest('hex');

  await writeFile(join(assets, 'SHA256SUMS'), sums);

  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(assets, name), content);
  }

  for (const [name, content] of Object.entries(options.changed ?? {})) {
    await writeFile(join(assets, name), content);
  }

  const pages = options.tagPages ?? [[{ name: 'v1.4.0', target: { oid: 'a'.repeat(40) } }]];

  await writeFile(
    join(stubs, 'tags-answer'),
    pages.map((nodes) => JSON.stringify({ data: { repository: { refs: { nodes } } } })).join('\n'),
  );

  const heldAssets = [];

  for (const asset of options.held ?? []) {
    const digest = asset.digest ?? `sha256:${digests[asset.name]}`;

    heldAssets.push({ name: asset.name, digest });
  }

  await writeFile(join(stubs, 'release-answer'), JSON.stringify({ assets: heldAssets }));

  const run = () =>
    runBashScript({
      script: fileURLToPath(new URL('attach-release-assets.sh', import.meta.url)),
      args: [],
      stubDirectory: stubs,
      env: {
        ASSETS: assets,
        SUMS_SHA256: options.sumsSHA256 ?? String(digests['SHA256SUMS']),
        TAG_MATCH: 'v*',
        TAG: '',
        REPOSITORY: 'zgeoff/example',
        SHA: 'a'.repeat(40),
        GH_TOKEN: 'token',
        GITHUB_OUTPUT: output,
        ...options.env,
      },
    });

  const readGHCalls = async () => {
    const log = await readFile(join(stubs, 'gh-calls.log'), 'utf8');

    return log
      .split('\n')
      .filter(Boolean)
      .map((call) => call.replaceAll(assets, '<assets>'));
  };

  // Each upload as `<tag> <file name>`.
  const readUploads = async () => {
    const calls = await readGHCalls();

    return calls
      .filter((call) => call.startsWith('gh release upload'))
      .map((call) => {
        const words = call.split(' ');

        return `${words[3]} ${words[4]?.replace('<assets>/', '')}`;
      });
  };

  const readOutput = async () => {
    const text = await readFile(output, 'utf8');

    return text;
  };

  return { run, readGHCalls, readUploads, readOutput };
}

test('it uploads each missing file in list order, then SHA256SUMS, and outputs the tag', async () => {
  const ctx = await setupTest();
  const result = await ctx.run();
  const output = await ctx.readOutput();
  const uploads = await ctx.readUploads();

  expect({ ...result, output, uploads }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
    output: 'tag=v1.4.0\nversion=1.4.0\n',
    uploads: ['v1.4.0 app-linux', 'v1.4.0 app-macos', 'v1.4.0 SHA256SUMS'],
  });
});

test('it never replaces an asset', async () => {
  const ctx = await setupTest();

  await ctx.run();

  const calls = await ctx.readGHCalls();

  expect(calls.filter((call) => call.includes('--clobber'))).toStrictEqual([]);
});

test('it fails and uploads nothing when SHA256SUMS differs from the output of the building job', async () => {
  const ctx = await setupTest({ sumsSHA256: 'f'.repeat(64) });
  const result = await ctx.run();
  const calls = await ctx.readGHCalls();

  expect({ ...result, calls }).toStrictEqual({
    exitCode: 1,
    stdout: `::error::the SHA-256 of SHA256SUMS is not ${'f'.repeat(64)}, the one that the building job output\n`,
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing when a file fails its checksum', async () => {
  const ctx = await setupTest({ changed: { 'app-macos': 'tampered\n' } });
  const result = await ctx.run();
  const calls = await ctx.readGHCalls();

  expect({ ...result, calls }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::a file in'),
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing when the folder holds a file that SHA256SUMS does not list', async () => {
  const ctx = await setupTest({
    files: { 'app-linux': 'linux build\n', extra: 'unlisted\n' },
    listed: ['app-linux'],
  });

  const result = await ctx.run();
  const calls = await ctx.readGHCalls();

  expect({ ...result, calls }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::extra is in'),
    stderr: '',
    calls: [],
  });
});

test('it fails and uploads nothing when SHA256SUMS lists a file the folder lacks', async () => {
  const ctx = await setupTest({
    files: { 'app-linux': 'linux build\n' },
    listed: ['app-linux', 'app-macos'],
  });

  const result = await ctx.run();
  const calls = await ctx.readGHCalls();

  expect({ ...result, calls }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('::error::a file in'),
    stderr: '',
    calls: [],
  });
});

test('it fails when a required variable is unset', async () => {
  const ctx = await setupTest({ env: { REPOSITORY: '', SHA: '' } });
  const result = await ctx.run();

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '::error::REPOSITORY SHA must be set\n',
    stderr: '',
  });
});

test('it warns, uploads nothing and outputs nothing when no matching tag is at the commit', async () => {
  const ctx = await setupTest({
    tagPages: [[{ name: 'v1.4.0', target: { oid: 'b'.repeat(40) } }]],
  });

  const result = await ctx.run();
  const output = await ctx.readOutput();
  const uploads = await ctx.readUploads();

  expect({ ...result, output, uploads }).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::no release tag matching v* points at aaaaaaa, so this run's files are not that release; not attaching\n`,
    stderr: '',
    output: 'tag=\nversion=\n',
    uploads: [],
  });
});

test('it ignores a tag at the commit that does not match the glob', async () => {
  const ctx = await setupTest({
    tagPages: [
      [
        { name: 'sync-v33', target: { oid: 'a'.repeat(40) } },
        { name: 'v1.4.0', target: { oid: 'a'.repeat(40) } },
      ],
    ],
  });

  const result = await ctx.run();
  const output = await ctx.readOutput();

  expect({ exitCode: result.exitCode, output }).toStrictEqual({
    exitCode: 0,
    output: 'tag=v1.4.0\nversion=1.4.0\n',
  });
});

test('it fails and uploads nothing when two matching tags are at the commit', async () => {
  const ctx = await setupTest({
    tagPages: [
      [
        { name: 'v1.4.0', target: { oid: 'a'.repeat(40) } },
        { name: 'v1.4.1', target: { oid: 'a'.repeat(40) } },
      ],
    ],
  });

  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ ...result, uploads }).toStrictEqual({
    exitCode: 1,
    stdout: `::error::more than one release tag matching v* points at aaaaaaa: v1.4.0 v1.4.1\n`,
    stderr: '',
    uploads: [],
  });
});

test('it attaches to an annotated tag at the commit', async () => {
  const ctx = await setupTest({
    tagPages: [
      [{ name: 'v1.4.0', target: { oid: 'd'.repeat(40), target: { oid: 'a'.repeat(40) } } }],
    ],
  });

  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ exitCode: result.exitCode, uploads }).toStrictEqual({
    exitCode: 0,
    uploads: ['v1.4.0 app-linux', 'v1.4.0 app-macos', 'v1.4.0 SHA256SUMS'],
  });
});

test('it finds the tag on the second page of tags', async () => {
  const ctx = await setupTest({
    tagPages: [
      [{ name: 'sync-v33', target: { oid: 'a'.repeat(40) } }],
      [{ name: 'v1.4.0', target: { oid: 'a'.repeat(40) } }],
    ],
  });

  const result = await ctx.run();
  const output = await ctx.readOutput();

  expect({ exitCode: result.exitCode, output }).toStrictEqual({
    exitCode: 0,
    output: 'tag=v1.4.0\nversion=1.4.0\n',
  });
});

test('it fails and uploads nothing when the tags cannot be read', async () => {
  const ctx = await setupTest({ tagsFail: true });
  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ ...result, uploads }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::reading the tags of zgeoff/example failed\n',
    stderr: '',
    uploads: [],
  });
});

test('it attaches to the named release with a warning, without reading the tags', async () => {
  const ctx = await setupTest({ env: { TAG: 'v1.3.0' } });
  const result = await ctx.run();
  const calls = await ctx.readGHCalls();
  const output = await ctx.readOutput();

  expect({ ...result, calls, output }).toStrictEqual({
    exitCode: 0,
    stdout: `::warning::attaching to v1.3.0 without checking that its tag points at aaaaaaa\n`,
    stderr: '',
    calls: [
      'gh release view v1.3.0 --repo zgeoff/example --json assets',
      'gh release upload v1.3.0 <assets>/app-linux --repo zgeoff/example',
      'gh release upload v1.3.0 <assets>/app-macos --repo zgeoff/example',
      'gh release upload v1.3.0 <assets>/SHA256SUMS --repo zgeoff/example',
    ],
    output: 'tag=v1.3.0\nversion=1.3.0\n',
  });
});

test('it uploads only the missing files, then SHA256SUMS last', async () => {
  const ctx = await setupTest({ held: [{ name: 'app-linux' }] });
  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ exitCode: result.exitCode, uploads }).toStrictEqual({
    exitCode: 0,
    uploads: ['v1.4.0 app-macos', 'v1.4.0 SHA256SUMS'],
  });
});

test('it skips an asset that the release holds with the same digest, and says so', async () => {
  const ctx = await setupTest({
    held: [{ name: 'app-linux' }, { name: 'app-macos' }, { name: 'SHA256SUMS' }],
  });

  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ ...result, uploads }).toStrictEqual({
    exitCode: 0,
    stdout:
      'skipping app-linux: the release holds it already\nskipping app-macos: the release holds it already\nskipping SHA256SUMS: the release holds it already\n',
    stderr: '',
    uploads: [],
  });
});

test('it fails on an asset with another digest, uploads the other files, and never uploads SHA256SUMS', async () => {
  const ctx = await setupTest({
    held: [{ name: 'app-linux', digest: `sha256:${'0'.repeat(64)}` }],
  });

  const result = await ctx.run();
  const uploads = await ctx.readUploads();
  const output = await ctx.readOutput();

  expect({ ...result, uploads, output }).toStrictEqual({
    exitCode: 1,
    stdout:
      '::error::the release v1.4.0 already holds a different app-linux, and this job replaces none\n::error::not uploading SHA256SUMS, since the release lacks a file it lists\n',
    stderr: '',
    uploads: ['v1.4.0 app-macos'],
    output: '',
  });
});

test('it fails on an asset with no digest', async () => {
  const ctx = await setupTest({ held: [{ name: 'app-macos', digest: '' }] });
  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ exitCode: result.exitCode, uploads }).toStrictEqual({
    exitCode: 1,
    uploads: ['v1.4.0 app-linux'],
  });
});

test('it fails and uploads nothing when the release is missing', async () => {
  const ctx = await setupTest({ releaseMissing: true });
  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ ...result, uploads }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::reading the release v1.4.0 of zgeoff/example failed\n',
    stderr: '',
    uploads: [],
  });
});

test('it outputs the pre-release version of a scoped tag', async () => {
  const ctx = await setupTest({
    tagPages: [[{ name: '@scope/cli@2.0.1-rc.1', target: { oid: 'a'.repeat(40) } }]],
    env: { TAG_MATCH: '@scope/cli@*' },
  });

  const result = await ctx.run();
  const output = await ctx.readOutput();

  expect({ exitCode: result.exitCode, output }).toStrictEqual({
    exitCode: 0,
    output: 'tag=@scope/cli@2.0.1-rc.1\nversion=2.0.1-rc.1\n',
  });
});

test('it fails and uploads nothing when the tag names no version', async () => {
  const ctx = await setupTest({ tagPages: [[{ name: 'v1.4', target: { oid: 'a'.repeat(40) } }]] });
  const result = await ctx.run();
  const uploads = await ctx.readUploads();

  expect({ ...result, uploads }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::the tag v1.4 ends in no MAJOR.MINOR.PATCH version\n',
    stderr: '',
    uploads: [],
  });
});
