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

test('#seed gives a pull request the head sha it names', () => {
  const ctx = setupTest();
  const sha = 'b'.repeat(40);

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln', headSHA: sha, files: { 'a.txt': 'b' } });

  expect(pull.headSHA).toBe(sha);

  expect(ctx.github.commits.read({ repo: 'acme/kiln', sha })).toMatchObject({
    parents: [pull.baseSHA],
    files: { 'a.txt': 'b' },
  });
});

test('#seed makes a branch for a pull request that names no head and no files', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln', title: 'Glaze' });

  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: pull.head })?.sha).toBe(pull.headSHA);
  expect(pull.headSHA).not.toBe(pull.baseSHA);
});

test('#seed refuses a head sha that a commit has', () => {
  const ctx = setupTest();
  const sha = 'b'.repeat(40);

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', headSHA: sha });

  expect(() => ctx.github.pulls.seed({ repo: 'acme/kiln', headSHA: sha })).toThrow(
    'exists already',
  );
});

test('#update pushes a commit with the head sha it names', () => {
  const ctx = setupTest();
  const sha = 'c'.repeat(40);

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln' });

  ctx.github.pulls.update({ repo: 'acme/kiln', number: pull.number }, { headSHA: sha });

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: pull.number })?.headSHA).toBe(sha);

  expect(ctx.github.commits.read({ repo: 'acme/kiln', sha })?.parents).toStrictEqual([
    pull.headSHA,
  ]);
});

test('#seed leaves a branch alone when a pull request that names no head takes it', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const branch = ctx.github.branches.seed({
    repo: 'acme/kiln',
    name: 'change-1',
    files: { 'a.txt': 'b' },
  });

  expect(ctx.github.pulls.seed({ repo: 'acme/kiln' }).headSHA).toBe(branch.sha);
});

test('#seed makes the missing branch that a pull request with a head sha names', () => {
  const ctx = setupTest();
  const sha = 'b'.repeat(40);

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', headSHA: sha });

  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: 'glaze' })?.sha).toBe(sha);
});

test('#update refuses a new head sha for a closed pull request', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const pull = ctx.github.pulls.seed({ repo: 'acme/kiln', state: 'closed' });
  const key = { repo: 'acme/kiln', number: pull.number };

  expect(() => ctx.github.pulls.update(key, { headSHA: 'c'.repeat(40) })).toThrow('is closed');
  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: pull.head })?.sha).toBe(pull.headSHA);
});
