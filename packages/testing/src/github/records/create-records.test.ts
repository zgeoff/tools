import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../create-fake-github.ts';
import type { FakeGitHub } from '../types.ts';

test('it fills what a seed leaves out, and counts IDs past a given one', () => {
  const github = createFakeGitHub();
  const given = github.apps.seed({ id: 40 });
  const counted = github.apps.seed({});

  expect([given.clientID, counted.id, counted.slug]).toStrictEqual(['Iv1.app40', 41, 'app-41']);
});

test.each([
  ['apps', (github: FakeGitHub) => github.apps.seed({ id: 1 })],
  ['users', (github: FakeGitHub) => github.users.seed({ login: 'mira' })],
  ['repos', (github: FakeGitHub) => github.repos.seed({ fullName: 'acme/kiln' })],
  [
    'branchRules',
    (github: FakeGitHub) =>
      github.branchRules.seed({ id: 1, repo: 'acme/kiln', branch: 'main', type: 'deletion' }),
  ],
])('#seed throws for a key of %s that exists', (_kind, seed) => {
  const github = createFakeGitHub();

  seed(github);

  expect(() => seed(github)).toThrow('exists already');
});

test('#update throws for a key that is missing', () => {
  const github = createFakeGitHub();

  expect(() => github.repos.update('acme/kiln', { private: true })).toThrow('no repo has the key');
});

test('#list filters by fields, oldest first', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln', private: true });
  github.repos.seed({ fullName: 'acme/shed' });
  github.repos.seed({ fullName: 'acme/barn', private: true });

  const names = github.repos.list({ private: true }).map((repo) => repo.fullName);

  expect(names).toStrictEqual(['acme/kiln', 'acme/barn']);
});

test('it creates the user that a repo or a collaborator names', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln' });
  github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'read' });

  expect(github.users.list().map((user) => user.login)).toStrictEqual(['acme', 'mira']);
});

test('it reads back every kind of record it seeds', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const status = github.statuses.seed({ repo: 'acme/kiln', sha, context: 'unit' });
  const run = github.checkRuns.seed({ repo: 'acme/kiln', sha, name: 'unit' });
  const token = github.tokens.seed({ user: 'mira' });

  github.statuses.update(status.id, { state: 'error' });
  github.checkRuns.update(run.id, { conclusion: 'failure', status: 'completed' });

  expect([
    github.statuses.read(status.id)?.state,
    github.checkRuns.read(run.id)?.conclusion,
    github.tokens.read(token.token)?.user,
    run.status,
  ]).toStrictEqual(['error', 'failure', 'mira', 'queued']);
});

test('it keeps the sha of a commit that an update changes, and a made-up sha as given', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln' });
  github.commits.seed({ repo: 'acme/kiln', sha: 'abc1', files: { 'a.txt': 'a' } });

  const commit = github.commits.update({ repo: 'acme/kiln', sha: 'abc1' }, { verified: true });

  expect(commit).toMatchObject({ sha: 'abc1', verified: true, files: { 'a.txt': 'a' } });
});

test('it stores each seeded and updated time of a check in one form', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln' });

  const run = github.checkRuns.seed({
    repo: 'acme/kiln',
    sha: 'abc',
    name: 'unit',
    startedAt: '2026-05-01T12:00:00+02:00',
  });

  const status = github.statuses.seed({ repo: 'acme/kiln', sha: 'abc', context: 'unit' });
  const updated = github.statuses.update(status.id, { updatedAt: '2026-05-01T12:00:00.250Z' });

  expect([run.startedAt, updated.updatedAt]).toStrictEqual([
    '2026-05-01T10:00:00Z',
    '2026-05-01T12:00:00Z',
  ]);
});

test('it reads, lists and updates each kind of record of a pull request', () => {
  const github = createFakeGitHub();

  github.apps.seed({ id: 3 });
  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'b.txt': 'b' } });

  const issue = github.issues.seed({ repo: 'acme/kiln', state: 'closed' });
  const comment = github.issueComments.seed({ repo: 'acme/kiln', number: 1 });
  const review = github.reviews.seed({ repo: 'acme/kiln', number: 1 });
  const note = github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'b.txt' });
  const release = github.releases.seed({ repo: 'acme/kiln', tag: 'v1' });
  const run = github.workflowRuns.seed({ repo: 'acme/kiln' });
  const delivery = github.deliveries.seed({ appID: 3 });

  github.issues.update({ repo: 'acme/kiln', number: issue.number }, { title: 'Crack' });
  github.issueComments.update(comment.id, { body: 'seen' });
  github.reviews.update(review.id, { event: 'APPROVE' });
  github.reviewComments.update(note.id, { line: null });
  github.releases.update(release.id, { publishedAt: '2026-05-01T12:00:00+01:00' });
  github.workflowRuns.update(run.id, { status: 'in_progress' });
  github.deliveries.update(delivery.id, { statusCode: 500 });

  expect([
    github.issues.read({ repo: 'acme/kiln', number: issue.number })?.title,
    github.issueComments.read(comment.id)?.body,
    github.reviews.read(review.id)?.event,
    github.reviewComments.read(note.id)?.line,
    github.reviewThreads.read('PRRT_1')?.rootCommentID,
    github.releases.read(release.id)?.publishedAt,
    github.workflowRuns.read(run.id)?.status,
    github.deliveries.read(delivery.id)?.statusCode,
    github.issues.list({ state: 'closed' }).length,
  ]).toStrictEqual([
    'Crack',
    'seen',
    'APPROVE',
    null,
    note.id,
    '2026-05-01T11:00:00Z',
    'in_progress',
    500,
    1,
  ]);
});

test('#seed refuses a token with no holder', () => {
  const github = createFakeGitHub();

  expect(() => github.tokens.seed({})).toThrow('a token needs a user or an installationID');
});

test('#seed refuses a pull request whose head is missing and has no files', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  expect(() => github.pulls.seed({ repo: 'acme/kiln', head: 'nope' })).toThrow('needs files');
});

test('#seed throws for a commit whose computed sha exists', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln' });
  github.commits.seed({ repo: 'acme/kiln', authorLogin: 'mira' });

  expect(() => github.commits.seed({ repo: 'acme/kiln', authorLogin: 'finch' })).toThrow(
    'exists already',
  );
});

test('it keeps the base of a pull request that is seeded closed', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const pull = github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'b.txt': 'b' },
    state: 'closed',
  });

  github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'c.txt': 'c' } });

  expect(github.pulls.read({ repo: 'acme/kiln', number: 1 })?.baseSHA).toBe(pull.baseSHA);
});

test('#update takes a new user or issue id out of those a later seed counts', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln' });
  github.issues.seed({ repo: 'acme/kiln', number: 1 });
  github.users.update('acme', { id: 40 });
  github.issues.update({ repo: 'acme/kiln', number: 1 }, { id: 70 });

  const user = github.users.seed({ login: 'mira' });
  const issue = github.issues.seed({ repo: 'acme/kiln' });

  expect([user.id, issue.id]).toStrictEqual([41, 71]);
});

test('it makes a login that ends in [bot] a bot, unless the seed says otherwise', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln' });
  github.issues.seed({ repo: 'acme/kiln', title: 'Crack', user: 'potter[bot]' });
  github.users.seed({ login: 'mira' });
  github.users.seed({ login: 'odd[bot]', type: 'User' });

  expect(github.users.read('potter[bot]')?.type).toBe('Bot');
  expect(github.users.read('mira')?.type).toBe('User');
  expect(github.users.read('odd[bot]')?.type).toBe('User');
});
