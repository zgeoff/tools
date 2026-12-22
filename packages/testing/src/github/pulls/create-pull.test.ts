import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('#seed refuses a pull request id that another pull request has', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', id: 5, files: { 'b.txt': 'b' } });

  expect(() => ctx.github.pulls.seed({ repo: 'acme/kiln', id: 5, files: {} })).toThrow();
  expect(ctx.github.branches.list()).toHaveLength(2);
});

test('#update keeps the id of a pull request', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', id: 5, files: { 'b.txt': 'b' } });

  expect(ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, { id: 6 }).id).toBe(5);
});
