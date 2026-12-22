import { expect, test } from 'bun:test';
import { http } from 'msw';
import { waitFor } from '../../core/wait-for.ts';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it writes nothing for a request that reset overtook in a wrapper', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const arrival = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  ctx.github.intercept(async (_request, answer) => {
    arrival.resolve();

    await release.promise;

    return answer();
  });

  const pending = fetch('https://api.github.com/repos/acme/kiln/issues', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ title: 'Old request' }),
  });

  await arrival.promise;

  ctx.github.reset();
  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });
  release.resolve();

  const response = await pending;

  expect(response.status).toBe(503);
  expect([ctx.github.issues.list(), ctx.github.requests]).toStrictEqual([[], []]);
});

test('it writes nothing for a request whose body was still arriving at reset', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const body = new TransformStream<Uint8Array, Uint8Array>();

  const writer = body.writable.getWriter();

  const pending = fetch('https://api.github.com/repos/acme/kiln/issues', {
    method: 'POST',
    body: body.readable,
  });

  await writer.write(new TextEncoder().encode('{"title":'));

  await waitFor(() => {
    expect(ctx.github.requests).toHaveLength(1);
  });

  ctx.github.reset();

  await writer.write(new TextEncoder().encode('"Old request"}'));
  await writer.close();

  const response = await pending;

  expect(response.status).toBe(503);
  expect(ctx.github.requests).toStrictEqual([]);
});

test('it keeps the place of a GraphQL request whose body is still arriving', async () => {
  const ctx = setupTest();

  const body = new TransformStream<Uint8Array, Uint8Array>();

  const writer = body.writable.getWriter();

  const pending = fetch('https://api.github.com/graphql?first', {
    method: 'POST',
    body: body.readable,
  });

  await writer.write(new TextEncoder().encode('{"query":'));

  await waitFor(() => {
    expect(ctx.github.requests).toHaveLength(1);
  });

  await fetch('https://api.github.com/graphql?second', {
    method: 'POST',
    body: JSON.stringify({ query: '{ __typename }' }),
  });

  await writer.write(new TextEncoder().encode('"{ __typename }"}'));
  await writer.close();

  await pending;

  expect(ctx.github.requests.map((request) => request.path)).toStrictEqual([
    '/graphql?first',
    '/graphql?second',
  ]);
});

test('it records no GraphQL request that it passes on', async () => {
  const ctx = setupTest();

  // Listed after the fake's handlers, so it answers only what the fake passes on.
  const fallback = http.post('https://api.github.com/graphql', () => new Response('passed on'));

  network.use(...ctx.github.handlers, fallback);

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    body: JSON.stringify({ query: '{ viewer { login } }' }),
  });

  const body = await response.text();

  expect(body).toBe('passed on');
  expect(ctx.github.requests).toStrictEqual([]);
});
