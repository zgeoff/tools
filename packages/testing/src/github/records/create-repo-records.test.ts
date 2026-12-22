import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('#update drops the parameters of a rule whose type changes', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const rule = ctx.github.branchRules.seed({
    repo: 'acme/kiln',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'build' }],
      strict_required_status_checks_policy: false,
    },
  });

  const updated = ctx.github.branchRules.update(rule.id, { type: 'deletion' });

  expect(updated).toStrictEqual({
    id: rule.id,
    repo: 'acme/kiln',
    branch: 'main',
    type: 'deletion',
  });
});

test('#seed refuses a repo id that another repo has', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ id: 3, fullName: 'acme/kiln' });

  expect(() => ctx.github.repos.seed({ id: 3, fullName: 'acme/glaze' })).toThrow();
});

test('#update keeps the id of a repo', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ id: 3, fullName: 'acme/kiln' });

  expect(ctx.github.repos.update('acme/kiln', { id: 4 }).id).toBe(3);
});
