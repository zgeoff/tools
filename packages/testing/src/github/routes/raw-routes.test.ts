import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it downloads a file by sha and by a branch whose name holds a slash', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'docs/fire.md': 'hot' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze/blue' });

  const sha = ctx.github.branches.list()[0]?.sha;

  const bySHA = await fetch(`https://raw.githubusercontent.com/acme/kiln/${sha}/docs/fire.md`);

  const byBranch = await fetch(
    `https://raw.githubusercontent.com/acme/kiln/glaze/blue/docs/fire.md`,
  );

  const texts = [await bySHA.text(), await byBranch.text()];

  expect(texts).toStrictEqual(['hot', 'hot']);
});

test.each([
  ['a missing file', false, 'nope.txt'],
  ['a private repo and no token', true, 'a.txt'],
])('it answers 404 for %s', async (_title, isPrivate, path) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: isPrivate, files: { 'a.txt': 'a' } });

  const response = await fetch(`https://raw.githubusercontent.com/acme/kiln/main/${path}`);

  expect(response.status).toBe(404);
});
