import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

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
