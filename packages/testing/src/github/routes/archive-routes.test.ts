import { expect, test } from 'bun:test';
import { lstatSync, readdirSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { createFakeClock } from '../../clock/create-fake-clock.ts';
import { createTempDir } from '../../fs/create-temp-dir.ts';
import type { TempDir } from '../../fs/types.ts';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  // Made by the first extraction, so a test that extracts nothing makes no folder.
  let directory: TempDir | undefined;

  // Extracts with the real tar, and returns the folder that holds what the archive did.
  const extractArchive = async (response: Response): Promise<string> => {
    directory ??= createTempDir('archive');

    const archive = join(directory.path, 'archive.tar.gz');

    const bytes = await response.arrayBuffer();

    await Bun.write(archive, bytes);
    await Bun.$`tar -xzf ${archive} -C ${directory.path} && rm ${archive}`.quiet();

    return directory.path;
  };

  return { github, extractArchive };
}

test('it redirects to the archive of the default branch on codeload', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    redirect: 'manual',
  });

  expect([response.status, response.headers.get('location')]).toStrictEqual([
    302,
    'https://codeload.github.com/acme/kiln/legacy.tar.gz/refs/heads/main',
  ]);
});

test('it puts every file of the commit under one folder named for the repo and sha', async () => {
  const ctx = setupTest();
  const longPath = `glazes/${'celadon/'.repeat(14)}${'n'.repeat(120)}.txt`;

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: {
      'README.md': '# kiln\n',
      'bin/logo.png': new Uint8Array([137, 80, 0, 255, 10, 13, 0]),
      [longPath]: 'pale green\n',
      latest: { symlink: 'README.md' },
      deepest: { symlink: longPath },
    },
  });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball/main');
  const directory = await ctx.extractArchive(response);

  const root = join(directory, `acme-kiln-${sha.slice(0, 7)}`);

  expect({
    folders: readdirSync(directory),
    readme: await Bun.file(join(root, 'README.md')).text(),
    logo: await Bun.file(join(root, 'bin/logo.png')).bytes(),
    long: await Bun.file(join(root, longPath)).text(),
    links: [readlinkSync(join(root, 'latest')), readlinkSync(join(root, 'deepest'))],
  }).toStrictEqual({
    folders: [`acme-kiln-${sha.slice(0, 7)}`],
    readme: '# kiln\n',
    logo: new Uint8Array([137, 80, 0, 255, 10, 13, 0]),
    long: 'pale green\n',
    links: ['README.md', longPath],
  });
});

test('it keeps the executable bit of a file that the tree records as executable', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const headers = { authorization: `Bearer ${ctx.github.tokens.seed({ user: 'acme' }).token}` };
  const api = 'https://api.github.com/repos/acme/kiln/git';
  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const tree = await fetch(`${api}/trees`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      tree: [
        { path: 'fire.sh', mode: '100755', content: 'echo hot\n' },
        { path: 'clay.txt', mode: '100644', content: 'wet\n' },
        { path: 'vendor/glaze', mode: '160000', type: 'commit', sha: 'a'.repeat(40) },
      ],
    }),
  });

  const shaSchema = z.object({ sha: z.string() });

  const treeBody: unknown = await tree.json();

  const written = shaSchema.parse(treeBody);

  const commit = await fetch(`${api}/commits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'fire', tree: written.sha, parents: [head] }),
  });

  const made: unknown = await commit.json();

  const sha = shaSchema.parse(made).sha;

  const response = await fetch(`https://api.github.com/repos/acme/kiln/tarball/${sha}`);
  const directory = await ctx.extractArchive(response);

  const root = join(directory, `acme-kiln-${sha.slice(0, 7)}`);

  const executable = ['fire.sh', 'clay.txt'].map(
    (file) => (lstatSync(join(root, file)).mode & 0o100) !== 0,
  );

  const submodule = readdirSync(join(root, 'vendor/glaze'));

  expect([executable, submodule]).toStrictEqual([[true, false], []]);
});

test.each([
  ['a branch whose name holds a slash', 'glaze/blue', 'blue'],
  ['a tag', 'v1', 'clay'],
  ['a tag by its full ref', 'refs/tags/v1', 'clay'],
  ['a branch by its full ref, beside a tag of its name', 'refs/heads/both', 'blue'],
  ['a tag by its full ref, beside a branch of its name', 'refs/tags/both', 'clay'],
])('it answers the archive of %s', async (_title, ref, content) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'clay' } });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'both' });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze/blue', files: { 'a.txt': 'blue' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'both', files: { 'a.txt': 'blue' } });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/tarball/${ref}`);
  const directory = await ctx.extractArchive(response);

  const [folder = ''] = readdirSync(directory);

  const read = await Bun.file(join(directory, folder, 'a.txt')).text();

  expect(read).toBe(content);
});

test('it picks neither for a shared name under refs/ that is no branch or tag ref', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'refs/notes/pick' });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'refs/notes/pick' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball/refs/notes/pick', {
    redirect: 'manual',
  });

  expect(response.status).toBe(300);
});

test('it picks neither a branch nor a tag for a name that both have', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'v1' });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball/v1', {
    redirect: 'manual',
  });

  const body: unknown = await response.json();

  const base = 'https://github.com/acme/kiln/tarball/refs';

  expect({ status: response.status, link: response.headers.get('link'), body }).toStrictEqual({
    status: 300,
    link: `<${base}/heads/v1>; rel="alternate", <${base}/tags/v1>; rel="alternate"`,
    body: {
      message: `'v1' has multiple possibilities: ${base}/heads/v1, ${base}/tags/v1`,
      documentation_url: 'https://docs.github.com/rest',
      status: '300',
    },
  });
});

test.each([
  ['an unknown ref', 'https://api.github.com/repos/acme/kiln/tarball/nope'],
  ['an unknown repo', 'https://api.github.com/repos/acme/vase/tarball'],
  ['an empty repo', 'https://api.github.com/repos/acme/bare/tarball'],
  ['an unknown ref on codeload', 'https://codeload.github.com/acme/kiln/legacy.tar.gz/nope'],
])('it answers 404 for %s', async (_title, url) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.repos.seed({ fullName: 'acme/bare' });

  const response = await fetch(url, { redirect: 'manual' });

  expect(response.status).toBe(404);
});

test('it lets a caller that sees a private repo follow the redirect to its archive', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

  const token = ctx.github.tokens.seed({ user: 'acme' }).token;

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers: { authorization: `Bearer ${token}` },
  });

  const directory = await ctx.extractArchive(response);

  expect(readdirSync(directory)).toHaveLength(1);
});

test.each([
  ['the API', 'https://api.github.com/repos/acme/kiln/tarball'],
  ['codeload', 'https://codeload.github.com/acme/kiln/legacy.tar.gz/main'],
  [
    'codeload with a made-up token',
    'https://codeload.github.com/acme/kiln/legacy.tar.gz/main?token=x',
  ],
])(
  'it hides the archive of a private repo from a caller with no access on %s',
  async (_on, url) => {
    const ctx = setupTest();

    ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

    const response = await fetch(url, { redirect: 'manual' });

    expect(response.status).toBe(404);
  },
);

test('it opens only the repo that an archive URL was made for', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });
  ctx.github.repos.seed({ fullName: 'acme/vase', private: true, files: { 'a.txt': 'a' } });

  const token = ctx.github.tokens.seed({ user: 'acme' }).token;

  const link = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'manual',
  });

  const location = link.headers.get('location') ?? '';

  const statuses = await Promise.all(
    [location, location.replace('/kiln/', '/vase/')].map(async (url) => {
      const response = await fetch(url);

      return response.status;
    }),
  );

  expect(statuses).toStrictEqual([200, 404]);
});

test('it refuses an installation that cannot read the contents of a private repo', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { issues: 'read' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers: { authorization: 'Bearer ghs_potter' },
    redirect: 'manual',
  });

  expect(response.status).toBe(403);
});

test('it redirects to its own host for a GitHub Enterprise address', async () => {
  const ctx = setupTest();
  const enterprise = createFakeGitHub({ apiURL: 'https://ghe.example/api/v3' });

  network.use(...enterprise.handlers);
  enterprise.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const response = await fetch('https://ghe.example/api/v3/repos/acme/kiln/tarball');
  const directory = await ctx.extractArchive(response);

  expect([new URL(response.url).pathname, readdirSync(directory)]).toStrictEqual([
    '/_codeload/acme/kiln/legacy.tar.gz/refs/heads/main',
    [expect.stringMatching(/^acme-kiln-[\da-f]{7}$/u)],
  ]);
});

test('it redirects to the server itself and answers the archive there', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'clay' } });

  const token = ctx.github.tokens.seed({ user: 'acme' }).token;
  const server = ctx.github.startServer();

  const link = await fetch(`${server.url}/repos/acme/kiln/tarball`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'manual',
  });

  const location = link.headers.get('location') ?? '';

  const archive = await fetch(location);
  const directory = await ctx.extractArchive(archive);

  const [folder = ''] = readdirSync(directory);

  expect([location, await Bun.file(join(directory, folder, 'a.txt')).text()]).toStrictEqual([
    expect.stringContaining(`${server.url}/_codeload/acme/kiln/`),
    'clay',
  ]);
});

test.each([
  ['with no ref', 'tarball'],
  ['by its full ref', 'tarball/refs/heads/main'],
])(
  'it redirects to the default branch %s though a branch and a tag are named after that ref',
  async (_title, path) => {
    const ctx = setupTest();

    ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
    ctx.github.branches.seed({ repo: 'acme/kiln', name: 'refs/heads/main' });
    ctx.github.tags.seed({ repo: 'acme/kiln', name: 'refs/heads/main' });

    const response = await fetch(`https://api.github.com/repos/acme/kiln/${path}`, {
      redirect: 'manual',
    });

    expect([response.status, response.headers.get('location')]).toStrictEqual([
      302,
      'https://codeload.github.com/acme/kiln/legacy.tar.gz/refs/heads/main',
    ]);
  },
);

test.each([
  [299_999, 200],
  [300_000, 404],
])('it answers a private archive link %i ms after it was made with %i', async (age, status) => {
  const clock = createFakeClock({ startMs: Date.parse('2026-05-01T00:00:00Z') });
  const github = createFakeGitHub({ clock });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

  const token = github.tokens.seed({ user: 'acme' }).token;

  const link = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'manual',
  });

  clock.advance(age);

  const response = await fetch(link.headers.get('location') ?? '');

  expect(response.status).toBe(status);
});

test('it refuses an expired archive link to a caller that sends its authorization', async () => {
  const clock = createFakeClock({ startMs: Date.parse('2026-05-01T00:00:00Z') });
  const github = createFakeGitHub({ clock });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

  const headers = { authorization: `Bearer ${github.tokens.seed({ user: 'acme' }).token}` };

  const link = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers,
    redirect: 'manual',
  });

  clock.advance(300_000);

  const response = await fetch(link.headers.get('location') ?? '', { headers });

  expect(response.status).toBe(404);
});

test('it refuses a private archive link made before a reset, after making a new one', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

  const before = await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers: { authorization: `Bearer ${ctx.github.tokens.seed({ user: 'acme' }).token}` },
    redirect: 'manual',
  });

  ctx.github.reset();
  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'b' } });

  await fetch('https://api.github.com/repos/acme/kiln/tarball', {
    headers: { authorization: `Bearer ${ctx.github.tokens.seed({ user: 'acme' }).token}` },
    redirect: 'manual',
  });

  const response = await fetch(before.headers.get('location') ?? '');

  expect(response.status).toBe(404);
});

test('it answers 501 to an archive URL that misspells a dot', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const server = ctx.github.startServer();

  const response = await fetch(`${server.url}/_codeload/acme/kiln/legacyXtarYgz/main`);

  expect(response.status).toBe(501);
});

test('it keeps the REST routes of an API address whose path is that of codeload', async () => {
  const github = createFakeGitHub({ apiURL: 'https://ghe.example/_codeload' });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const response = await fetch('https://ghe.example/_codeload/repos/acme/kiln/tarball', {
    redirect: 'manual',
  });

  expect([response.status, response.headers.get('location')]).toStrictEqual([
    302,
    'https://ghe.example/_codeload/acme/kiln/legacy.tar.gz/refs/heads/main',
  ]);
});

test('it answers a REST path that looks like an archive below an API address at /_codeload', async () => {
  const github = createFakeGitHub({ apiURL: 'https://ghe.example/_codeload' });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'orchard/legacy.tar.gz', files: { 'a.txt': 'a' } });
  github.repos.seed({ fullName: 'repos/orchard', files: { 'a.txt': 'a' } });

  const response = await fetch(
    'https://ghe.example/_codeload/repos/orchard/legacy.tar.gz/commits/main',
  );

  expect(response.headers.get('content-type')).toContain('application/json');
});

test('it keeps a byte order mark that starts the target of a symlink', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: { latest: { symlink: '\u{FEFF}fruit.txt' } },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/tarball');
  const directory = await ctx.extractArchive(response);

  const [folder = ''] = readdirSync(directory);

  expect(readlinkSync(join(directory, folder, 'latest'))).toBe('\u{FEFF}fruit.txt');
});
