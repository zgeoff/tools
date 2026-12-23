import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';
import type { BranchRule, BranchRuleSeed } from './branch-rules/types.ts';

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

test.each<[string, BranchRule, Partial<BranchRuleSeed>]>([
  [
    'a type that takes none',
    { type: 'deletion' },
    { parameters: { required_status_checks: [], strict_required_status_checks_policy: false } },
  ],
  ['another type', { type: 'update' }, { parameters: { max_file_size: 5 } }],
])('#update refuses parameters alone on %s', (_title, typed, changes) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const rule = ctx.github.branchRules.seed({ repo: 'acme/kiln', branch: 'main', ...typed });

  expect(() => ctx.github.branchRules.update(rule.id, changes)).toThrow();
  expect(ctx.github.branchRules.read(rule.id)).toStrictEqual(rule);
});

test('#update takes parameters that fit the stored type', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const rule = ctx.github.branchRules.seed({ repo: 'acme/kiln', branch: 'main', type: 'update' });

  const updated = ctx.github.branchRules.update(rule.id, {
    parameters: { update_allows_fetch_and_merge: true },
  });

  expect(updated).toStrictEqual({
    id: rule.id,
    repo: 'acme/kiln',
    branch: 'main',
    type: 'update',
    parameters: { update_allows_fetch_and_merge: true },
  });
});

test('#seed refuses a repo id that another repo has', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ id: 3, fullName: 'acme/kiln' });

  expect(() => ctx.github.repos.seed({ id: 3, fullName: 'acme/glaze' })).toThrow();
});

test.each([
  [
    'a branch seed',
    (github: ReturnType<typeof createFakeGitHub>) =>
      github.branches.seed({ repo: 'acme/kiln', name: 'topic/nested' }),
  ],
  [
    'a pull request seed',
    (github: ReturnType<typeof createFakeGitHub>) =>
      github.pulls.seed({ repo: 'acme/kiln', head: 'topic/nested', files: { 'a.txt': 'b' } }),
  ],
])('it refuses %s of a branch that git cannot hold beside another', (_title, seedNested) => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  github.branches.seed({ repo: 'acme/kiln', name: 'topic' });

  expect(() => seedNested(github)).toThrow();
  expect(github.branches.list().map((branch) => branch.name)).toStrictEqual(['main', 'topic']);
});

test('#update gives the name of a repo to another id', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', id: 41 });
  ctx.github.repos.update('acme/kiln', { id: 42 });

  const response = await fetch('https://api.github.com/repos/acme/kiln');
  const body = await response.json();

  expect(body).toMatchObject({ full_name: 'acme/kiln', id: 42 });
});

test('#update keeps the id of a repo when it names none', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', id: 41 });

  expect(ctx.github.repos.update('acme/kiln', { private: true })).toMatchObject({ id: 41 });
});

test('#update refuses an id that another repo has', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', id: 41 });
  ctx.github.repos.seed({ fullName: 'acme/shed', id: 42 });

  expect(() => ctx.github.repos.update('acme/kiln', { id: 42 })).toThrow('has the id 42 already');
  expect(ctx.github.repos.read('acme/kiln')?.id).toBe(41);
});

test('#seed never repeats an id that an update gave', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', id: 41 });
  ctx.github.repos.update('acme/kiln', { id: 42 });

  expect(ctx.github.repos.seed({ fullName: 'acme/shed' }).id).toBe(43);
});

test('#update keeps the id of a repo when its files clash with a branch', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', id: 41, files: { 'a.txt': 'a' } });

  expect(() =>
    ctx.github.repos.update('acme/kiln', {
      id: 42,
      defaultBranch: 'main/nested',
      files: { 'a.txt': 'b' },
    }),
  ).toThrow();

  expect(ctx.github.repos.read('acme/kiln')?.id).toBe(41);
});
