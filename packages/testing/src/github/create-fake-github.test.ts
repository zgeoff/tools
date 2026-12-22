import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { buildAppJWT } from '../test-utils/build-app-jwt.ts';
import { network } from '../test-utils/mocks/network.ts';
import { readAnswers } from '../test-utils/read-answers.ts';
import { runNetworkFixture } from '../test-utils/run-network-fixture.ts';
import { createFakeGitHub } from './create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it keeps the state of each fake apart', async () => {
  const ctx = setupTest();
  const other = createFakeGitHub({ apiURL: 'https://ghe.example/api/v3' });

  network.use(...other.handlers);
  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const mine = await fetch('https://api.github.com/repos/acme/kiln');
  const theirs = await fetch('https://ghe.example/api/v3/repos/acme/kiln');

  expect([mine.status, theirs.status, other.repos.list()]).toStrictEqual([200, 404, []]);
});

test('it restores its first state on reset', async () => {
  const ctx = setupTest();

  const seed = () => {
    ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

    return [
      ctx.github.repos.list()[0]?.id,
      ctx.github.branches.list()[0]?.sha,
      ctx.github.tokens.seed({ user: 'acme' }).token,
    ];
  };

  const first = seed();

  ctx.github.intercept(() => new Response('wrapped'));

  await fetch('https://api.github.com/repos/acme/kiln');

  ctx.github.reset();

  const emptied = [ctx.github.repos.list(), ctx.github.users.list(), ctx.github.requests];

  expect(emptied).toStrictEqual([[], [], []]);
  expect(seed()).toStrictEqual(first);

  const response = await fetch('https://api.github.com/repos/acme/kiln');

  expect(response.status).toBe(200);
});

test('it records each request with its method, path, headers and body, in arrival order', async () => {
  const ctx = setupTest();

  await fetch('https://api.github.com/repos/acme/kiln?per_page=2');

  await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    headers: { 'x-kiln': 'hot' },
    body: '{"content":"a"}',
  });

  expect(ctx.github.requests).toStrictEqual([
    { method: 'GET', path: '/repos/acme/kiln?per_page=2', headers: expect.any(Object), body: '' },
    {
      method: 'POST',
      path: '/repos/acme/kiln/git/blobs',
      headers: expect.objectContaining({ 'x-kiln': 'hot' }),
      body: '{"content":"a"}',
    },
  ]);
});

test('it runs the newest wrapper first, each before the access check', async () => {
  const ctx = setupTest();
  const order: string[] = [];

  ctx.github.intercept((_request, answer) => {
    order.push('older');

    return answer();
  });

  ctx.github.intercept((_request, answer) => {
    order.push('newer');
    ctx.github.repos.seed({ fullName: 'acme/kiln' });

    return answer();
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln');

  expect([response.status, order]).toStrictEqual([200, ['newer', 'older']]);
});

test('it lets a wrapper act after the fake answered, and read the request body', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const token = ctx.github.tokens.seed({ user: 'acme' }).token;

  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'acme', permission: 'admin' });

  const seen: unknown[] = [];

  ctx.github.intercept(async (request, answer) => {
    const sent = await request.json();

    seen.push(sent);

    const response = await answer();

    seen.push(response.status);

    return response;
  });

  await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: '{"content":"b"}',
  });

  expect(seen).toStrictEqual([{ content: 'b' }, 201]);
});

test('it lets a wrapper answer in place of the fake, with a network error too', async () => {
  const ctx = setupTest();

  ctx.github.intercept(() => Response.error());

  await expect(fetch('https://api.github.com/repos/acme/kiln')).rejects.toThrow();
});

test('it wraps the requests that come through its server', async () => {
  const ctx = setupTest();
  const server = ctx.github.startServer();

  ctx.github.intercept(() => new Response('held', { status: 429 }));

  const response = await fetch(`${server.url}/repos/acme/kiln`);

  expect(response.status).toBe(429);
});

test('it links the pages of its server with the address of that server', async () => {
  const ctx = setupTest();
  const server = ctx.github.startServer();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze' });

  const response = await fetch(`${server.url}/repos/acme/kiln/git/matching-refs/heads/?per_page=1`);

  const next = `<${server.url}/repos/acme/kiln/git/matching-refs/heads/?per_page=1&page=2>`;

  expect(response.headers.get('link')).toStartWith(`${next}; rel="next"`);
});

test('it leaves a request that a test answers itself out of the requests', async () => {
  const ctx = setupTest();

  network.use(http.get('https://api.github.com/app', () => HttpResponse.json({ id: 9 })));

  const response = await fetch('https://api.github.com/app');
  const body = await response.json();

  expect([body, ctx.github.requests]).toStrictEqual([{ id: 9 }, []]);
});

test('it answers the same calls the same way through msw and through its server', async () => {
  const ctx = setupTest();
  const server = ctx.github.startServer();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln' } });

  const paths = [
    '/repos/acme/kiln/contents/README.md',
    '/repos/acme/kiln/git/matching-refs/heads/',
    '/repos/acme/kiln/pulls',
    '/repos/acme/missing',
  ];

  const throughNetwork = await readAnswers('https://api.github.com', paths);
  const throughServer = await readAnswers(server.url, paths);

  expect(throughNetwork.map(([status]) => status)).toStrictEqual([200, 200, 200, 404]);
  expect(throughServer).toStrictEqual(throughNetwork);
  expect(ctx.github.requests).toHaveLength(8);
});

test('it answers GraphQL and a delivery the same way through msw and through its server', async () => {
  const ctx = setupTest();
  const server = ctx.github.startServer();
  const app = ctx.github.apps.seed({ id: 3 });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 3, iat: now - 60, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.releases.seed({ repo: 'acme/kiln', tag: 'v1' });
  ctx.github.deliveries.seed({ id: '9007199254740993', appID: 3 });

  const token = ctx.github.tokens.seed({ user: 'mira' }).token;

  const answers = await Promise.all(
    ['https://api.github.com', server.url].map(async (base) => {
      const graphql = await fetch(`${base}/graphql`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({
          query: '{ repository(owner: "acme", name: "kiln") { release(tagName: "v1") { id } } }',
        }),
      });

      const delivery = await fetch(`${base}/app/hook/deliveries`, {
        headers: { authorization: `Bearer ${jwt}` },
      });

      return [graphql.status, await graphql.text(), delivery.status, await delivery.text()];
    }),
  );

  expect(answers[1]).toStrictEqual(answers[0]);

  expect(answers[0]).toMatchObject([
    200,
    expect.stringContaining('"release":{"id"'),
    200,
    expect.stringContaining('"id":9007199254740993,'),
  ]);
});

test('it answers an unknown route on its server with 501, naming the method and path', async () => {
  const ctx = setupTest();
  const server = ctx.github.startServer();

  const response = await fetch(`${server.url}/repos/acme/kiln/forks`, { method: 'POST' });
  const body = await response.json();

  expect([response.status, body]).toStrictEqual([
    501,
    expect.objectContaining({
      message: 'The fake GitHub has no route for POST /repos/acme/kiln/forks',
    }),
  ]);
});

test('it serves below the path of a GitHub Enterprise address', async () => {
  const github = createFakeGitHub({ apiURL: 'https://ghe.example/api/v3' });
  const server = github.startServer();

  github.repos.seed({ fullName: 'acme/kiln' });

  const response = await fetch(`${server.url}/api/v3/repos/acme/kiln`);
  const body = await response.json();

  expect(body).toMatchObject({
    url: `${server.url}/api/v3/repos/acme/kiln`,
    html_url: 'https://ghe.example/acme/kiln',
  });
});

test('it leaves a route it does not have to fail the test through msw', async () => {
  const fake = JSON.stringify(`${import.meta.dir}/create-fake-github.ts`);

  const result = await runNetworkFixture({
    'network.ts': `
      import { createTestNetwork } from './kit.ts';
      import { createFakeGitHub } from ${fake};

      createTestNetwork({ handlers: createFakeGitHub().handlers });
    `,
    'unknown.test.ts': `
      import { test } from 'bun:test';

      test('it asks for a route the fake lacks', async () => {
        await fetch('https://api.github.com/repos/acme/kiln/forks').catch(() => {});
      });
    `,
  });

  expect(result.stderr).toContain('GET https://api.github.com/repos/acme/kiln/forks');
  expect(result.stderr).toContain(' 0 pass\n 1 fail');
});

test('it leaves a GraphQL field it does not have to fail the test through msw', async () => {
  const fake = JSON.stringify(`${import.meta.dir}/create-fake-github.ts`);

  const result = await runNetworkFixture({
    'network.ts': `
      import { createTestNetwork } from './kit.ts';
      import { createFakeGitHub } from ${fake};

      createTestNetwork({ handlers: createFakeGitHub().handlers });
    `,
    'unknown.test.ts': `
      import { test } from 'bun:test';

      test('it asks for a field the fake lacks', async () => {
        await fetch('https://api.github.com/graphql', {
          method: 'POST',
          body: JSON.stringify({ query: '{ viewer { login } }' }),
        }).catch(() => {});
      });
    `,
  });

  expect(result.stderr).toContain('POST https://api.github.com/graphql');
  expect(result.stderr).toContain(' 0 pass\n 1 fail');
});
