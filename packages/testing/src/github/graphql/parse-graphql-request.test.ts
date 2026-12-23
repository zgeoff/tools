import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';
import { toNodeID } from '../render/to-node-id.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it answers only the selected fields, through aliases and fragments', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: `# a comment
        query Read {
          mine: repository(owner: "acme", name: "kiln") {
            ...Parts
            ... on Repository { full: nameWithOwner }
          }
        }
        fragment Parts on Repository { name }`,
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: { mine: { name: 'kiln', full: 'acme/kiln' } } });
});

test('it takes the default of a variable the request leaves out, in fragments too', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: `fragment Parts on Query { other: repository(owner: "acme", name: $name) { name } }
        query Read($owner: String! = """
              acme
            """, $name: String! = "kiln") {
          repository(owner: $owner, name: "kiln") { nameWithOwner }
          ...Parts
        }`,
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({
    data: { repository: { nameWithOwner: 'acme/kiln' }, other: { name: 'kiln' } },
  });
});

test('it runs the operation that the request names', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'query Read { one: repository(owner: "acme", name: "kiln") { name } } query Again { two: repository(owner: "acme", name: "kiln") { name } }',
      operationName: 'Again',
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: { two: { name: 'kiln' } } });
});

test.each([
  ['an empty name for an anonymous operation', '{ __typename }', ''],
  ['a document that does not parse', 'query {', null],
  ['an empty document', '', null],
  ['a document that is one word', 'nonsense', null],
  ['a document with a stray character', '{ __typename ? }', null],
  ['a directive the schema lacks', 'query Read @cached { __typename }', null],
  ['a fragment that spreads itself', '{ ...Loop } fragment Loop on Query { ...Loop }', null],
  [
    'an argument the fake does not take',
    '{ repository(owner: "a", name: "b", followRenames: true) { id } }',
    null,
  ],
  [
    'a variable with no value',
    'query($owner: String!) { repository(owner: $owner, name: "b") { id } }',
    null,
  ],
])('it answers 200 with errors and runs nothing for %s', async (_title, query, operationName) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query, operationName }),
  });

  const body = await response.json();

  expect([response.status, body]).toStrictEqual([200, { errors: expect.toBeArrayOfSize(1) }]);
});

test.each([
  ['@skip(if: true)', {}],
  ['@include(if: false)', {}],
  ['@skip(if: $hidden)', { hidden: true }],
])('it leaves out a selection marked %s', async (directive, variables) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const declared = 'hidden' in variables ? '($hidden: Boolean!)' : '';

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: `query${declared} { repository(owner: "acme", name: "kiln") { name id ${directive} } }`,
      variables,
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: { repository: { name: 'kiln' } } });
});

test.each([
  ['name id @skip(if: false) @include(if: true)', { name: 'kiln', id: expect.toBeString() }],
  ['name ...Parts @skip(if: true)', { name: 'kiln' }],
  ['name ... on Repository @include(if: false) { id }', { name: 'kiln' }],
  ['name ... @skip(if: true) { id }', { name: 'kiln' }],
])('it selects what the directives of "{ %s }" leave in', async (selections, repository) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  // A fragment that nothing spreads is refused, so one is declared only for the row that uses it.
  const fragment = selections.includes('...Parts') ? 'fragment Parts on Repository { id }' : '';

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query: `{ repository(owner: "acme", name: "kiln") { ${selections} } } ${fragment}`,
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: { repository } });
});

test('it changes nothing when the variable of a @skip has no value', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($skip: Boolean!) { resolveReviewThread(input: { threadId: "PRRT_1" }) @skip(if: $skip) { clientMutationId } }',
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ errors: expect.toBeArrayOfSize(1) });
  expect(ctx.github.reviewThreads.read('PRRT_1')?.isResolved).toBeFalse();
});

test.each([
  ['{ nonexistent @skip(if: true) }', 'nonexistent'],
  ['{ repository(owner: "a", name: "b") { fakeField } }', 'fakeField'],
  ['{ repository(owner: "a", name: "b") { id diskUsage @include(if: false) } }', 'diskUsage'],
  ['{ repository(owner: "a", name: "b") { ... on Node { id } } }', 'Node'],
  ['{ ...Parts } fragment Parts on Query { viewer { login } }', 'viewer'],
  ['{ __schema { types { name } } }', '__schema'],
])('it answers "%s" with 501 on its server, naming what it lacks', async (query, name) => {
  const ctx = setupTest();
  const server = ctx.github.startServer();

  const response = await fetch(`${server.url}/graphql`, {
    method: 'POST',
    body: JSON.stringify({ query }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([
    501,
    { message: `The fake GitHub has no route for POST /graphql naming ${name}` },
  ]);
});

test('it refuses a ref name that is not a string', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const id = toNodeID('Repository', ctx.github.repos.read('acme/kiln')?.id ?? 0);

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: { input: { repositoryId: id, refUpdates: [{ name: 5, afterOid: 6 }] } },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ errors: [{ type: 'UNPROCESSABLE' }] });
});

test.each([
  ['a document that does not parse', JSON.stringify({ query: 'query {' })],
  ['a body that is not JSON', 'query {'],
])('it answers 401 to %s with no token', async (_title, text) => {
  setupTest();

  const response = await fetch('https://api.github.com/graphql', { method: 'POST', body: text });

  expect(response.status).toBe(401);
});

test.each([
  [
    'query Read { ...A } fragment A on Query { __typename }',
    'Missing',
    'Unknown operation named "Missing".',
  ],
  [
    'query A { __typename } query B { __typename }',
    null,
    'Must provide operation name if query contains multiple operations.',
  ],
])('it refuses "%s" run as %p, saying why', async (query, operationName, message) => {
  const ctx = setupTest();

  ctx.github.tokens.seed({ token: 'ghs_potter', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ query, operationName }),
  });

  const body = await response.json();

  expect([response.status, body]).toStrictEqual([200, { errors: [{ message }] }]);
});
