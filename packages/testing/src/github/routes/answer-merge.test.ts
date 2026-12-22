import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['merge', ['base', 'head']],
  ['squash', ['base']],
  ['rebase', ['base']],
])('it moves the base branch on a %s, with the parents %p', async (method, parents) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
  });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  const base = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const known: Readonly<Record<string, string>> = { base, head: pull.headSHA };

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ merge_method: method, sha: pull.headSHA }),
  });

  const bodyJSON = await response.json();

  const body = z.object({ sha: z.string(), merged: z.boolean() }).parse(bodyJSON);
  const commit = ctx.github.commits.read({ repo: 'acme/kiln', sha: body.sha });

  expect([body.merged, commit?.parents, commit?.files]).toStrictEqual([
    true,
    parents.map((parent) => known[parent] ?? ''),
    { 'README.md': '# kiln\n', 'fire.ts': 'hot\n', 'glaze.ts': 'blue\n' },
  ]);

  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha).toBe(body.sha);

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })).toMatchObject({
    merged: true,
    state: 'closed',
    mergeCommitSHA: body.sha,
    mergedBy: 'potter[bot]',
    baseSHA: base,
  });
});

test('it merges a pull request from a fork', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    headRepo: 'mira/kiln',
    head: 'glaze',
    files: { 'a.txt': 'a' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  const contents = await fetch('https://api.github.com/repos/acme/kiln/contents/a.txt');

  expect([response.status, contents.status]).toStrictEqual([200, 200]);
});

test('it answers 409 when the head moved', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ sha: 'f'.repeat(40) }),
  });

  expect(response.status).toBe(409);
});

test.each([
  ['a draft', { draft: true }],
  ['a closed pull request', { state: 'closed' }],
  ['one that is not mergeable', { mergeable: false }],
] as const)('it answers 405 to %s', async (_title, changes) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, changes);

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test('it answers 405 when both sides changed a path to different content', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'glaze.ts': 'red' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.mergeable).toBeFalse();
});

test('it waits for the checks that protection and rules require', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
  });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  const head = { repo: 'acme/kiln', sha: pull.headSHA };

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { requiredChecks: ['unit'] });

  ctx.github.branchRules.seed({
    repo: 'acme/kiln',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'lint' }],
      strict_required_status_checks_policy: false,
    },
  });

  ctx.github.checkRuns.seed({ ...head, name: 'unit', conclusion: 'success' });
  ctx.github.statuses.seed({ ...head, context: 'lint', state: 'pending' });

  const waiting = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  ctx.github.statuses.seed({ ...head, context: 'lint' });

  const passed = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  const waitingAnswer = await waiting.json();

  expect(waitingAnswer).toMatchObject({
    message: 'Required status check "lint" is expected.',
  });

  expect([waiting.status, passed.status]).toStrictEqual([405, 200]);
});

test('it needs contents: write to merge', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  ctx.github.installations.update(7, { permissions: { pull_requests: 'write' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect([response.status, response.headers.get('x-accepted-github-permissions')]).toStrictEqual([
    403,
    'contents=write',
  ]);
});

test.each([
  ['another app', 41, 405],
  ['the app it names', 40, 200],
])('it takes a required check from %s', async (_title, appID, status) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 40, slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'a.txt': 'a' } });

  ctx.github.branchRules.seed({
    repo: 'acme/kiln',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'unit', integration_id: app.id }],
      strict_required_status_checks_policy: false,
    },
  });

  ctx.github.checkRuns.seed({
    repo: 'acme/kiln',
    sha: pull.headSHA,
    name: 'unit',
    conclusion: 'success',
    appID,
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(status);
});

test.each([
  ['refuses while another app is red', 41, 'success', 405],
  ['takes a later green run of the app over its red one', 40, 'success', 200],
] as const)('it %s for a check that names no app', async (_title, appID, conclusion, status) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 40, slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'a.txt': 'a' } });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { requiredChecks: ['unit'] });

  ctx.github.checkRuns.seed({
    repo: 'acme/kiln',
    sha: pull.headSHA,
    name: 'unit',
    conclusion: 'failure',
    appID: 40,
  });

  ctx.github.checkRuns.seed({
    repo: 'acme/kiln',
    sha: pull.headSHA,
    name: 'unit',
    conclusion,
    appID,
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(status);
});

test('it matches a required status context whatever its case', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'a.txt': 'a' } });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { requiredChecks: ['CI'] });
  ctx.github.statuses.seed({ repo: 'acme/kiln', sha: pull.headSHA, context: 'ci' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(200);
});

test('it answers 405 to a conflict on a pull request seeded as mergeable', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'a.txt': 'blue' },
    mergeable: true,
  });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'a.txt': 'red' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test.each([
  ['a file that the other side makes a folder', 'dir', 'dir/nested'],
  ['a folder that the other side makes a file', 'dir/nested', 'dir'],
])('it answers 405 to %s', async (_title, ours, theirs) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { [theirs]: 'blue' } });
  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { [ours]: 'red' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test('it answers 405 to a rebase that would drop what a merge commit resolved', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const root = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const commit = { repo: 'acme/kiln', parents: [root] };
  const left = ctx.github.commits.seed({ ...commit, files: { left: 'l' } });
  const right = ctx.github.commits.seed({ ...commit, files: { right: 'r' } });

  const joined = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [left.sha, right.sha],
    files: { right: 'r', resolved: 'by hand' },
  });

  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', sha: joined.sha });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ merge_method: 'rebase' }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([405, { message: "This branch can't be rebased" }]);
});
