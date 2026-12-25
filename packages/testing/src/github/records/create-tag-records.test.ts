import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  return { github: createFakeGitHub() };
}

test('it points a seeded tag with no sha at the head of the default branch', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const tag = ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });

  expect([tag, ctx.github.tags.read({ repo: 'acme/kiln', name: 'v1' })]).toStrictEqual([
    { repo: 'acme/kiln', name: 'v1', sha: head },
    { repo: 'acme/kiln', name: 'v1', sha: head },
  ]);
});

test('it lists and updates seeded tags', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = 'a'.repeat(40);

  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v2', sha });
  ctx.github.tags.update({ repo: 'acme/kiln', name: 'v1' }, { sha });

  expect(ctx.github.tags.list({ sha })).toStrictEqual([
    { repo: 'acme/kiln', name: 'v1', sha },
    { repo: 'acme/kiln', name: 'v2', sha },
  ]);
});

test.each([
  ['a tag of an unknown repo', { repo: 'acme/vase', name: 'v2' }],
  ['a tag that exists', { repo: 'acme/kiln', name: 'v1' }],
  ['a tag whose name is a folder of another', { repo: 'acme/kiln', name: 'v1/rc' }],
  ['a tag of an empty repo with no sha', { repo: 'acme/bare', name: 'v1' }],
])('it throws for %s', (_title, seed) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.repos.seed({ fullName: 'acme/bare' });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });

  expect(() => ctx.github.tags.seed(seed)).toThrow();
});

test('it gives a fork the tags of its parent', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });
  ctx.github.repos.seed({ fullName: 'mira/kiln', parent: 'acme/kiln' });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  expect(ctx.github.tags.list({ repo: 'mira/kiln' })).toStrictEqual([
    { repo: 'mira/kiln', name: 'v1', sha: head },
  ]);
});

test('it removes the tags on reset', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });
  ctx.github.reset();

  expect(ctx.github.tags.list()).toStrictEqual([]);
});
