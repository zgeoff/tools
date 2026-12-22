import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { seedDivergedPull } from '../../test-utils/seed-diverged-pull.ts';
import { seedInstalledRepo } from '../../test-utils/seed-installed-repo.ts';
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
  const seeded = seedDivergedPull(ctx.github);
  const known: Readonly<Record<string, string>> = { base: seeded.base, head: seeded.pull.headSHA };

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ merge_method: method, sha: seeded.pull.headSHA }),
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
    baseSHA: seeded.base,
  });
});

test('it merges a pull request from a fork', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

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

  seedDivergedPull(ctx.github);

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

  seedDivergedPull(ctx.github);

  ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, changes);

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test('it answers 405 when both sides changed a path to different content', async () => {
  const ctx = setupTest();

  seedDivergedPull(ctx.github);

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
  const seeded = seedDivergedPull(ctx.github);
  const head = { repo: 'acme/kiln', sha: seeded.pull.headSHA };

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { requiredChecks: ['unit'] });

  ctx.github.branchRules.seed({
    repo: 'acme/kiln',
    branch: 'main',
    type: 'required_status_checks',
    parameters: { required_status_checks: [{ context: 'lint' }] },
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

  seedDivergedPull(ctx.github);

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
