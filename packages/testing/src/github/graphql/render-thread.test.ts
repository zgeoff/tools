import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it pages the comments of a thread after a cursor', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, inReplyTo: 1 });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: `query($after: String) {
        repository(owner: "acme", name: "kiln") {
          pullRequest(number: 1) {
            reviewThreads { nodes { comments(first: 1, after: $after) { nodes { databaseId } pageInfo { hasNextPage } } } }
          }
        }
      }`,
      variables: { after: Buffer.from('cursor:1').toString('base64url') },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: [{ comments: { nodes: [{ databaseId: 2 }], pageInfo: { hasNextPage: false } } }],
          },
        },
      },
    },
  });
});

test('it names the kind of account that wrote a comment', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });
  ctx.github.users.seed({ login: 'potter[bot]', type: 'Bot' });

  ctx.github.reviewComments.seed({
    repo: 'acme/kiln',
    number: 1,
    author: 'potter[bot]',
    inReplyTo: 1,
  });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        '{ repository(owner: "acme", name: "kiln") { pullRequest(number: 1) { reviewThreads { nodes { comments { nodes { author { __typename login } } } } } } } }',
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: [
              {
                comments: {
                  nodes: [
                    { author: { __typename: 'User' } },
                    { author: { __typename: 'Bot', login: 'potter' } },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  });
});

test.each([0, -1, 101])('it refuses a page of %p threads or comments', async (first) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query: `query($first: Int) { repository(owner: "acme", name: "kiln") { pullRequest(number: 1) {
        refused: reviewThreads(first: $first) { totalCount }
      } } }`,
      variables: { first },
    }),
  });

  const comments = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query: `query($first: Int) { repository(owner: "acme", name: "kiln") { pullRequest(number: 1) {
        reviewThreads { nodes { comments(first: $first) { totalCount } } }
      } } }`,
      variables: { first },
    }),
  });

  const bodies = await Promise.all([response.json(), comments.json()]);

  expect(bodies).toMatchObject([
    { errors: [{ type: 'UNPROCESSABLE' }] },
    { errors: [{ type: 'UNPROCESSABLE' }] },
  ]);
});
