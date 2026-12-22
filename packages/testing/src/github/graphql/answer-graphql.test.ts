import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';
import { toNodeID } from '../render/to-node-id.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lists the review threads of a pull request, a page at a time', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const query = `query($cursor: String) {
    repository(owner: "acme", name: "kiln") {
      pullRequest(number: 1) {
        reviewThreads(first: 1, after: $cursor) {
          nodes { id isResolved comments(first: 1) { nodes { fullDatabaseId } } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }`;

  const first = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query, variables: {} }),
  });

  const firstBody = await first.json();

  const cursor = Buffer.from('cursor:1').toString('base64url');

  const second = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query, variables: { cursor } }),
  });

  const secondBody = await second.json();

  expect([firstBody, secondBody]).toMatchObject([
    {
      data: {
        repository: {
          pullRequest: {
            reviewThreads: {
              nodes: [
                {
                  id: 'PRRT_1',
                  isResolved: false,
                  comments: { nodes: [{ fullDatabaseId: '1' }] },
                },
              ],
              pageInfo: { hasNextPage: true, endCursor: cursor },
            },
          },
        },
      },
    },
    {
      data: {
        repository: {
          pullRequest: {
            reviewThreads: { nodes: [{ id: 'PRRT_2' }], pageInfo: { hasNextPage: false } },
          },
        },
      },
    },
  ]);
});

test.each([
  ['resolveReviewThread', true],
  ['unresolveReviewThread', false],
])('it sets the thread that %s names', async (mutation, isResolved) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });
  ctx.github.reviewThreads.update('PRRT_1', { isResolved: !isResolved });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: `mutation($id: ID!) { done: ${mutation}(input: { threadId: $id }) { thread { isResolved } } }`,
      variables: { id: 'PRRT_1' },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ data: { done: { thread: { isResolved } } } });
  expect(ctx.github.reviewThreads.read('PRRT_1')?.isResolved).toBe(isResolved);
});

test('it reads a release by its tag, and null for a tag with none', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.releases.seed({ id: 6, repo: 'acme/kiln', tag: 'v1' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'query Release($tag: String!) { repository(owner: "acme", name: "kiln") { release(tagName: $tag) { databaseId isDraft } none: release(tagName: "v9") { databaseId } } }',
      variables: { tag: 'v1' },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({
    data: { repository: { release: { databaseId: 6, isDraft: false }, none: null } },
  });
});

test.each([
  ['query { repository(owner: "acme", name: "nope") { id } }', 'NOT_FOUND'],
  [
    'query { repository(owner: "acme", name: "kiln") { pullRequest(number: 9) { id } } }',
    'NOT_FOUND',
  ],
  ['mutation { resolveReviewThread(input: { threadId: "no" }) { clientMutationId } }', 'NOT_FOUND'],
  [
    'mutation { updateRefs(input: { repositoryId: "no", refUpdates: [] }) { clientMutationId } }',
    'NOT_FOUND',
  ],
  [
    'mutation { disablePullRequestAutoMerge(input: { pullRequestId: "no" }) { clientMutationId } }',
    'NOT_FOUND',
  ],
])('it answers 200 with an error to "%s"', async (query, type) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query, variables: {} }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([200, { errors: [{ type }] }]);
});

test.each([
  ['mutation { resolveReviewThread(input: { threadId: "PRRT_1" }) { clientMutationId } }'],
  [
    'mutation { updateRefs(input: { repositoryId: "UmVwb3NpdG9yeTox", refUpdates: [] }) { clientMutationId } }',
  ],
  [
    'mutation($pull: ID!) { disablePullRequestAutoMerge(input: { pullRequestId: $pull }) { clientMutationId } }',
  ],
  ['query { repository(owner: "acme", name: "kiln") { pullRequest(number: 1) { id } } }'],
  ['query { repository(owner: "acme", name: "kiln") { release(tagName: "v1") { id } } }'],
])('it refuses a token without the permission for "%s"', async (query) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { metadata: 'read' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.repos.update('acme/kiln', { private: true });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const pull = toNodeID('PullRequest', ctx.github.pulls.list()[0]?.id ?? 0);

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query, variables: { pull } }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([200, { errors: [{ type: 'FORBIDDEN' }] }]);
});

test('it hides a private repo from a token without access to it', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: 'query { repository(owner: "acme", name: "kiln") { id } }',
      variables: {},
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ data: { repository: null }, errors: [{ type: 'NOT_FOUND' }] });
});

test.each([
  ['no token', undefined],
  ['an unknown token', 'Bearer nope'],
])('it answers 401 with %s', async (_title, authorization) => {
  setupTest();

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...(authorization !== undefined && { authorization }) },
    body: JSON.stringify({ query: 'query { repository(owner: "a", name: "b") { id } }' }),
  });

  expect(response.status).toBe(401);
});

test('it answers an error to a body with no GraphQL document', async () => {
  const ctx = setupTest();

  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query: 'query {', variables: {} }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ errors: [expect.any(Object)] });
});

test.each([
  ['query { viewer { login } }', 'viewer'],
  ['query { repository(owner: "a", name: "b") { issues(first: 1) { totalCount } } }', 'issues'],
  ['mutation { addStar(input: {}) { clientMutationId } }', 'addStar'],
])('it answers "%s" with 501 on its server, naming the field', async (query, field) => {
  const ctx = setupTest();
  const server = ctx.github.startServer();

  const response = await fetch(`${server.url}/graphql`, {
    method: 'POST',
    body: JSON.stringify({ query }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([
    501,
    { message: `The fake GitHub has no route for POST /graphql naming ${field}` },
  ]);
});

test('it serves GraphQL beside the REST path of a GitHub Enterprise address', async () => {
  const github = createFakeGitHub({ apiURL: 'https://ghe.example/api/v3' });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln' });
  github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://ghe.example/api/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query: '{ repository(owner: "acme", name: "kiln") { name } }' }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: { repository: expect.objectContaining({ name: 'kiln' }) } });
});
