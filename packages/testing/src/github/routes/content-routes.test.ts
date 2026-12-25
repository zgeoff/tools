import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads a file as base64', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: {
      'docs/fire.md': 'hot\n',
      'docs/more/cool.md': 'slow\n',
      'docs/link.md': { symlink: 'fire.md' },
      dangling: { symlink: 'nowhere' },
    },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents/docs/fire.md');
  const responseAnswer = await response.json();

  expect(responseAnswer).toMatchObject({
    type: 'file',
    encoding: 'base64',
    content: 'aG90Cg==\n',
    name: 'fire.md',
    path: 'docs/fire.md',
    size: 4,
  });
});

test('it lists a folder, and the root', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: {
      'docs/fire.md': 'hot\n',
      'docs/more/cool.md': 'slow\n',
      'docs/link.md': { symlink: 'fire.md' },
      dangling: { symlink: 'nowhere' },
    },
  });

  const folder = await fetch('https://api.github.com/repos/acme/kiln/contents/docs');
  const root = await fetch('https://api.github.com/repos/acme/kiln/contents');
  const folderAnswer = await folder.json();

  expect(folderAnswer).toMatchObject([
    { name: 'fire.md', type: 'file' },
    { name: 'link.md', type: 'symlink' },
    { name: 'more', type: 'dir' },
  ]);

  const rootAnswer = await root.json();

  expect(rootAnswer).toMatchObject([{ name: 'dangling' }, { name: 'docs' }]);
});

test.each([
  ['docs/link.md', { type: 'file', content: 'aG90Cg==\n' }],
  ['dangling', { type: 'symlink', target: 'nowhere' }],
])('it answers the link %s', async (path, answer) => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: {
      'docs/fire.md': 'hot\n',
      'docs/more/cool.md': 'slow\n',
      'docs/link.md': { symlink: 'fire.md' },
      dangling: { symlink: 'nowhere' },
    },
  });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/contents/${path}`);
  const responseAnswer = await response.json();

  expect(responseAnswer).toMatchObject(answer);
});

test('it reads a file at a ref, as bytes for the raw media type', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: {
      'docs/fire.md': 'hot\n',
      'docs/more/cool.md': 'slow\n',
      'docs/link.md': { symlink: 'fire.md' },
      dangling: { symlink: 'nowhere' },
    },
  });

  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'docs/fire.md': 'blue' } });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/contents/docs/fire.md?ref=glaze',
    {
      headers: { accept: 'application/vnd.github.raw+json' },
    },
  );

  const responseText = await response.text();

  expect(responseText).toBe('blue');
});

test('it gives no content for a file over a megabyte', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { big: 'a'.repeat(1_000_001) } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents/big');
  const responseAnswer = await response.json();

  expect(responseAnswer).toMatchObject({ encoding: 'none', content: '' });
});

test.each([
  ['a missing path', 'nope', { files: { dangling: { symlink: 'nowhere' } } }],
  ['a missing ref', 'dangling?ref=nope', { files: { dangling: { symlink: 'nowhere' } } }],
  ['an empty repo', 'dangling', {}],
])('it answers 404 for %s', async (_title, path, repo) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', ...repo });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/contents/${path}`);

  expect(response.status).toBe(404);
});

test('it gives a url that reads back a file whose name and branch hold a #', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', defaultBranch: 'try#1', files: { 'a#b': 'x' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents/a%23b');
  const bodyJSON = await response.json();

  const body = z.object({ url: z.string(), download_url: z.string() }).parse(bodyJSON);

  const followed = await fetch(body.url);
  const downloaded = await fetch(body.download_url);
  const downloadedText = await downloaded.text();

  expect([followed.status, downloadedText]).toStrictEqual([200, 'x']);
});

test('it lists a folder with the sha and the url of its tree', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'folder/a': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents');
  const bodyJSON = await response.json();

  const [folder] = z.array(z.object({ sha: z.string(), git_url: z.string() })).parse(bodyJSON);

  const tree = await fetch(folder?.git_url ?? '');
  const treeBody = await tree.json();

  expect(treeBody).toMatchObject({ sha: folder?.sha, tree: [{ path: 'a' }] });
});

test('it gives a folder as an object with entries to the object media type', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'folder/a': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents/folder', {
    headers: { accept: 'application/vnd.github.object+json' },
  });

  const body = await response.json();

  expect(body).toMatchObject({
    type: 'dir',
    name: 'folder',
    path: 'folder',
    entries: [{ name: 'a', path: 'folder/a', type: 'file' }],
  });
});

test('it reads a file at a tag', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'clay' } });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });
  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'a.txt': 'blue' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents/a.txt?ref=v1');
  const body: unknown = await response.json();

  const api = 'https://api.github.com/repos/acme/kiln';
  const self = `${api}/contents/a.txt?ref=v1`;
  const git = `${api}/git/blobs/47c3f4c9b149eeaf0476d80ea6fd1da5a4d73232`;
  const html = 'https://github.com/acme/kiln/blob/v1/a.txt';

  expect(body).toStrictEqual({
    type: 'file',
    encoding: 'base64',
    content: 'Y2xheQ==\n',
    name: 'a.txt',
    path: 'a.txt',
    size: 4,
    sha: '47c3f4c9b149eeaf0476d80ea6fd1da5a4d73232',
    url: self,
    git_url: git,
    html_url: html,
    download_url: 'https://raw.githubusercontent.com/acme/kiln/v1/a.txt',
    _links: { self, git, html },
  });
});
