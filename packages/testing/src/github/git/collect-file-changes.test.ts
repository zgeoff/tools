import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['adds', 'hello', `${String.fromCodePoint(65_279)}hello`],
  ['removes', `${String.fromCodePoint(65_279)}hello`, 'hello'],
])('it reports the line when a change %s a byte order mark', async (_title, before, after) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'bom.txt': before } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'bom.txt': after } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const body = await response.json();

  expect(body).toMatchObject([{ additions: 1, deletions: 1, patch: expect.stringContaining('+') }]);
});

test('it pairs each removed file with one added file at most', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'clay' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'fire',
    files: { 'a.txt': null, 'b.txt': 'clay', 'c.txt': 'clay' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const body = await response.json();

  expect(body).toMatchObject([
    { filename: 'b.txt', status: 'renamed', previous_filename: 'a.txt' },
    { filename: 'c.txt', status: 'added' },
  ]);
});

test('it shows a file that moved and changed as a removal and an addition', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'clay' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'fire',
    files: { 'a.txt': null, 'b.txt': 'clay and sand' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const body = await response.json();

  expect(body).toMatchObject([
    { filename: 'a.txt', status: 'removed' },
    { filename: 'b.txt', status: 'added' },
  ]);
});

test('it pairs an added file with the removed one of the same name first', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: { 'a/ash.txt': 'clay', 'b/memo.txt': 'clay' },
  });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'fire',
    files: { 'a/ash.txt': null, 'b/memo.txt': null, 'c/memo.txt': 'clay' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const body = await response.json();

  expect(body).toMatchObject([
    { filename: 'a/ash.txt', status: 'removed' },
    { filename: 'c/memo.txt', status: 'renamed', previous_filename: 'b/memo.txt' },
  ]);
});

test('it pairs no file with a symlink that holds the same text', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'fire.md' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'fire',
    files: { 'a.txt': null, 'link.md': { symlink: 'fire.md' } },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const body = await response.json();

  expect(body).toMatchObject([
    { filename: 'a.txt', status: 'removed' },
    { filename: 'link.md', status: 'added' },
  ]);
});
