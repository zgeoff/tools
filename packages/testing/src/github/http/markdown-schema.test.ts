import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['PATCH', '/pulls/1'],
  ['POST', '/issues/1/comments'],
  ['POST', '/pulls/1/reviews'],
])('it answers 422 to a %s of %s with a body over 65,536 characters', async (method, path) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'mira/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'mira/kiln', body: 'short' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch(`https://api.github.com/repos/mira/kiln${path}`, {
    method,
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ body: 'x'.repeat(65_537), event: 'COMMENT' }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.pulls.read({ repo: 'mira/kiln', number: 1 })?.body).toBe('short');
});

test('it takes a body of 65,536 characters', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'mira/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'mira/kiln' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/mira/kiln/pulls/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ body: 'x'.repeat(65_536) }),
  });

  expect(response.status).toBe(200);
});
