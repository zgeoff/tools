import { expect, test } from 'bun:test';
import { z } from 'zod';
import { createFakeClock } from '../../clock/create-fake-clock.ts';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads a pull request with its counts', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
    title: 'Glaze',
    labels: ['wet'],
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1');
  const responseAnswer = await response.json();

  expect(responseAnswer).toMatchObject({
    number: 1,
    title: 'Glaze',
    state: 'open',
    merged: false,
    mergeable: true,
    commits: 1,
    additions: 1,
    changed_files: 1,
    labels: [{ name: 'wet' }],
    head: { ref: 'glaze', sha: pull.headSHA, label: 'acme:glaze' },
    base: { ref: 'main', sha: pull.baseSHA },
    html_url: 'https://github.com/acme/kiln/pull/1',
  });
});

test.each([
  ['', [2, 1]],
  ['?direction=asc', [1, 2]],
  ['?head=mira:glaze', [2]],
  ['?head=acme:glaze', [1]],
  ['?base=nope', []],
  ['?state=closed', []],
])('it lists the pull requests of "%s"', async (query, numbers) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
    title: 'Glaze',
    labels: ['wet'],
  });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    headRepo: 'mira/kiln',
    head: 'glaze',
    files: { 'b.txt': 'b' },
  });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/pulls${query}`);
  const bodyJSON = await response.json();

  const body = z.array(z.object({ number: z.number() })).parse(bodyJSON);

  expect(body.map((pull) => pull.number)).toStrictEqual(numbers);
});

test('it lists the files and the commits of a pull request', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
    title: 'Glaze',
    labels: ['wet'],
  });

  const changed = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const commits = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/commits');
  const changedAnswer = await changed.json();

  expect(changedAnswer).toMatchObject([
    { filename: 'glaze.ts', status: 'added', patch: '@@ -0,0 +1 @@\n+blue' },
  ]);

  const commitsAnswer = await commits.json();

  expect(commitsAnswer).toMatchObject([{ sha: pull.headSHA }]);
});

test('it gives the patch that a seed names, and none for a binary file', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'a.ts': 'a\n', 'b.bin': new Uint8Array([0, 1]), 'c.ts': 'c\n' },
    patches: { 'a.ts': '@@ made up @@', 'c.ts': null },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const bodyJSON = await response.json();

  const body = z.array(z.object({ patch: z.string().optional() })).parse(bodyJSON);

  expect(body.map((file) => file.patch)).toStrictEqual(['@@ made up @@', undefined, undefined]);
});

test.each(['1', '1/files', '1/commits'])('it answers 404 for the missing pull %s', async (path) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/pulls/${path}`);

  expect(response.status).toBe(404);
});

test('it counts the comments of a pull request', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'b.txt': 'b' } });
  ctx.github.issueComments.seed({ repo: 'acme/kiln', number: 1 });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'b.txt' });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'b.txt' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1');
  const body = await response.json();

  expect(body).toMatchObject({ comments: 1, review_comments: 2 });
});

test('it opens a pull request as the app', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Glaze', head: 'glaze', base: 'main', body: 'why' }),
  });

  expect(response.status).toBe(201);

  expect(ctx.github.pulls.list({ repo: 'acme/kiln' })).toMatchObject([
    { number: 1, title: 'Glaze', body: 'why', user: 'potter[bot]', state: 'open' },
  ]);
});

test.each([
  ['a missing head', 'nope', 'main'],
  ['a missing base', 'glaze', 'nope'],
  ['no commits between them', 'main', 'main'],
  ['one open already', 'taken', 'main'],
])('it answers 422 to a pull request with %s', async (_title, head, base) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'taken', files: { 'b.txt': 'b' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Glaze', head, base }),
  });

  expect(response.status).toBe(422);
});

test('it edits a pull request, and keeps the head it closed with', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
    title: 'Glaze',
    labels: ['wet'],
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Reglaze', body: 'again', state: 'closed' }),
  });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'glaze' }, { files: { 'b.txt': 'b' } });

  expect(response.status).toBe(200);

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })).toMatchObject({
    title: 'Reglaze',
    body: 'again',
    state: 'closed',
    headSHA: pull.headSHA,
  });
});

test.each([
  ['a reopened merged pull request', { state: 'open' }],
  ['a missing base', { base: 'nope' }],
])('it answers 422 to %s', async (_title, request) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'a.txt': 'a' },
    merged: true,
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(422);
});

test('it shows a renamed file as a removal and an addition', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'README.md': null, 'NOTES.md': '# kiln\n' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/files');
  const body = await response.json();

  expect(body).toMatchObject([
    { filename: 'NOTES.md', status: 'added' },
    { filename: 'README.md', status: 'removed' },
  ]);
});

test.each([
  ['fork', 'acme/within'],
  ['acme/fork', 'acme/within'],
])('it opens a pull request from the head_repo %s of the same owner', async (headRepo, head) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.repos.seed({ fullName: 'acme/fork', parent: 'acme/kiln' });
  ctx.github.branches.seed({ repo: 'acme/fork', name: 'within', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      title: 'Glaze',
      head: head.replace('/', ':'),
      head_repo: headRepo,
      base: 'main',
    }),
  });

  expect(response.status).toBe(201);
  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.headRepo).toBe('acme/fork');
});

test('it orders seeded times with offsets by the instant', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'b.txt': 'b' },
    updatedAt: '2026-05-01T12:00:00+05:00',
  });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'fire',
    files: { 'c.txt': 'c' },
    updatedAt: '2026-05-01T09:00:00.500Z',
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls?sort=updated');
  const bodyJSON = await response.json();

  const body = z.array(z.object({ number: z.number(), updated_at: z.string() })).parse(bodyJSON);

  expect(body).toStrictEqual([
    { number: 1, updated_at: '2026-05-01T07:00:00Z' },
    { number: 2, updated_at: '2026-05-01T09:00:00Z' },
  ]);
});

test.each([
  ['?sort=updated', [2, 1]],
  ['?sort=updated&direction=desc', [1, 2]],
  ['?sort=created', [2, 1]],
  ['?head=ACME:glaze', [1]],
])('it orders and filters the pull requests of "%s"', async (query, numbers) => {
  const clock = createFakeClock({ startMs: Date.parse('2026-05-01T00:00:00Z') });
  const github = createFakeGitHub({ clock });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'b.txt': 'b' } });
  clock.advance(60_000);
  github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'c.txt': 'c' } });
  clock.advance(60_000);
  github.pulls.update({ repo: 'acme/kiln', number: 1 }, { title: 'Reglaze' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/pulls${query}`);
  const bodyJSON = await response.json();

  const body = z.array(z.object({ number: z.number() })).parse(bodyJSON);

  expect(body.map((pull) => pull.number)).toStrictEqual(numbers);
});
