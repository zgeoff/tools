import { expect, test } from 'bun:test';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { seedPushedCommit } from './seed-pushed-commit.ts';

function setupTest() {
  return { github: createFakeGitHub() };
}

test('it moves the branch to a commit on top of its head, with the author it is given', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/a', files: { 'a.txt': 'a' } });

  const before = ctx.github.branches.read({ repo: 'example/a', name: 'main' })?.sha;

  const pushed = seedPushedCommit(
    ctx.github,
    { repo: 'example/a', name: 'main' },
    { files: { 'b.txt': 'b' }, authorLogin: 'mira', verified: true },
  );

  expect(ctx.github.branches.read({ repo: 'example/a', name: 'main' })?.sha).toBe(pushed);

  expect(ctx.github.commits.read({ repo: 'example/a', sha: pushed })).toMatchObject({
    parents: [before],
    files: { 'a.txt': 'a', 'b.txt': 'b' },
    authorLogin: 'mira',
    verified: true,
  });
});

test('it throws for a branch that does not exist', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/a', files: {} });

  expect(() => seedPushedCommit(ctx.github, { repo: 'example/a', name: 'topic' }, {})).toThrow(
    'no branch topic',
  );
});
