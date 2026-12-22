import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it compares two commits that parted, with their files and patches', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'fire.ts': '' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...glaze');
  const body = await response.json();

  expect(body).toMatchObject({
    status: 'diverged',
    ahead_by: 1,
    behind_by: 1,
    total_commits: 1,
    files: [{ filename: 'glaze.ts', status: 'added', additions: 1, patch: '@@ -0,0 +1 @@\n+blue' }],
  });
});

test('it compares a branch of a fork by its owner', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    headRepo: 'mira/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...mira:glaze');
  const body = await response.json();

  expect(body).toMatchObject({ status: 'ahead', ahead_by: 1 });
});

test('it answers 404 to a comparison with a ref it does not have', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...nope');

  expect(response.status).toBe(404);
});

test('it reads a commit by branch name, with its files and its author', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const commit = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [head],
    files: { 'README.md': null },
    authorLogin: 'mira',
    verified: true,
  });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { sha: commit.sha });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/main');
  const body = await response.json();

  expect(body).toMatchObject({
    sha: commit.sha,
    author: { login: 'mira' },
    commit: { verification: { verified: true } },
    stats: { additions: 0, deletions: 1 },
    files: [{ filename: 'README.md', status: 'removed' }],
  });
});

test('it answers 422 for a commit it does not have', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/nope');

  expect(response.status).toBe(422);
});

test('it lists the newest check run of each name, for a branch', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const run = { repo: 'acme/kiln', sha: head, name: 'unit' };

  ctx.github.checkRuns.seed({ ...run, conclusion: 'failure' });
  ctx.github.checkRuns.seed({ ...run, conclusion: 'success' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/main/check-runs');
  const body = await response.json();

  expect(body).toMatchObject({
    total_count: 1,
    check_runs: [{ name: 'unit', status: 'completed', conclusion: 'success' }],
  });
});

test.each([
  ['failure', 'failure'],
  ['pending', 'pending'],
  ['success', 'success'],
] as const)('it combines a %s status into %s', async (state, combined) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  ctx.github.statuses.seed({ repo: 'acme/kiln', sha: head, context: 'unit', state });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/commits/${head}/status`);
  const body = await response.json();

  expect(body).toMatchObject({ state: combined, total_count: 1, statuses: [{ context: 'unit' }] });
});

test('it compares from the best common ancestor, not the first one found', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const first = ctx.github.commits.seed({ repo: 'acme/kiln', files: { 'a.txt': '1' } });

  const base = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [first.sha],
    files: { 'b.txt': '1' },
  });

  const next = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [base.sha],
    files: { 'c.txt': '1' },
  });

  const head = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [first.sha, next.sha],
    files: { 'b.txt': '1', 'c.txt': '1' },
  });

  const response = await fetch(
    `https://api.github.com/repos/acme/kiln/compare/${base.sha}...${head.sha}`,
  );

  const body = await response.json();

  expect(body).toMatchObject({
    merge_base_commit: { sha: base.sha },
    files: [{ filename: 'c.txt' }],
  });
});

test('it combines statuses whose contexts differ only by case into the newest', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  ctx.github.statuses.seed({ repo: 'acme/kiln', sha, context: 'CI', state: 'failure' });
  ctx.github.statuses.seed({ repo: 'acme/kiln', sha, context: 'ci', state: 'success' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/main/status');
  const body = await response.json();

  expect(body).toMatchObject({ state: 'success', total_count: 1 });
});

test('it pages the files of a commit', async () => {
  const ctx = { github: createFakeGitHub() };

  network.use(...ctx.github.handlers);
  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a', 'b.txt': 'b' } });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/commits/main?per_page=1&page=2',
  );

  const body = await response.json();

  expect(body).toMatchObject({ stats: { additions: 2 }, files: [{ filename: 'b.txt' }] });
  expect(response.headers.get('link')).toContain('rel="prev"');
});

test('it links the files of a commit past the first 300, with no query given', async () => {
  const ctx = { github: createFakeGitHub() };
  const names = Array.from({ length: 301 }, (_, at) => `${String(at).padStart(3, '0')}.txt`);

  network.use(...ctx.github.handlers);

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: Object.fromEntries(names.map((name) => [name, name])),
  });

  const first = await fetch('https://api.github.com/repos/acme/kiln/commits/main');

  const next = /<(?<url>[^>]+)>; rel="next"/u.exec(first.headers.get('link') ?? '')?.groups?.[
    'url'
  ];

  const second = await fetch(next ?? '');
  const firstBody = await first.json();
  const secondBody = await second.json();

  expect([firstBody, secondBody]).toMatchObject([
    { files: names.slice(0, 300).map((filename) => ({ filename })) },
    { files: [{ filename: '300.txt' }] },
  ]);
});

test('it leaves the files out of a later page of a comparison', async () => {
  const ctx = { github: createFakeGitHub() };

  network.use(...ctx.github.handlers);
  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'fire', files: { 'b.txt': 'b' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...fire?page=2');
  const body = await response.json();

  expect(body).not.toHaveProperty('files');
});

test('it lists no more than 3000 files of a commit', async () => {
  const ctx = { github: createFakeGitHub() };
  const names = Array.from({ length: 3001 }, (_, at) => `${String(at).padStart(4, '0')}.txt`);

  network.use(...ctx.github.handlers);

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: Object.fromEntries(names.map((name) => [name, 'x'])),
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/main?page=11');
  const body = await response.json();

  expect(body).toMatchObject({ files: [], stats: { additions: 3001 } });
});
