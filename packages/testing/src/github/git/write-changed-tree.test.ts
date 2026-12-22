import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it keeps a file when a commit deletes a path below it', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { x: 'blue', 'y.txt': 'y' } });

  const commit = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? ''],
    files: { 'x/y': null },
  });

  expect(commit.files).toStrictEqual({ x: 'blue', 'y.txt': 'y' });
});
