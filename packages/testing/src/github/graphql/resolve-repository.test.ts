import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it nulls only the refused field, with its type and path', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: '{ repository(owner: "acme", name: "kiln") { name pullRequest(number: 9) { id } } }',
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({
    data: { repository: { name: 'kiln', pullRequest: null } },
    errors: [
      {
        type: 'NOT_FOUND',
        message: 'Could not resolve to a PullRequest with the number of 9.',
        path: ['repository', 'pullRequest'],
        locations: expect.toBeArray(),
      },
    ],
  });
});
