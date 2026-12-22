import { expect, test } from 'bun:test';
import { z } from 'zod';
import { buildAppJWT } from '../../test-utils/build-app-jwt.ts';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lists the deliveries of an app, the newest first, with every digit of an id', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 3 });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now - 60, exp: now + 300 });

  ctx.github.deliveries.seed({
    id: '9007199254740993',
    appID: 3,
    statusCode: 502,
    deliveredAt: '2026-05-01T10:00:00Z',
  });

  ctx.github.deliveries.seed({ id: '7', appID: 3, deliveredAt: '2026-05-02T10:00:00Z' });

  const response = await fetch('https://api.github.com/app/hook/deliveries', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  const text = await response.text();

  expect(text).toMatch(/^\[\{"id":7,.*\},\{"id":9007199254740993,/u);
  expect(response.headers.has('link')).toBeFalse();
});

test('it pages deliveries by cursor, and a new delivery moves none', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 3 });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now - 60, exp: now + 300 });

  ctx.github.deliveries.seed({ appID: 3, deliveredAt: '2026-05-01T10:00:00Z' });
  ctx.github.deliveries.seed({ appID: 3, deliveredAt: '2026-05-02T10:00:00Z' });

  const first = await fetch('https://api.github.com/app/hook/deliveries?per_page=1', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  ctx.github.deliveries.seed({ appID: 3, deliveredAt: '2026-05-03T10:00:00Z' });

  const next = /^<(?<url>[^>]+)>; rel="next"$/u.exec(first.headers.get('link') ?? '')?.groups?.[
    'url'
  ];

  const second = await fetch(next ?? '', { headers: { authorization: `Bearer ${jwt}` } });
  const body = await second.json();

  expect(body).toMatchObject([{ id: 1 }]);
  expect(second.headers.has('link')).toBeFalse();
});

test.each([
  ['success', [1]],
  ['failure', [2]],
])('it lists the deliveries with the status %s', async (status, ids) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 3 });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now - 60, exp: now + 300 });

  ctx.github.deliveries.seed({ appID: 3, statusCode: 204 });
  ctx.github.deliveries.seed({ appID: 3, statusCode: 500 });

  const response = await fetch(`https://api.github.com/app/hook/deliveries?status=${status}`, {
    headers: { authorization: `Bearer ${jwt}` },
  });

  const bodyJSON = await response.json();

  const body = z.array(z.object({ id: z.number() })).parse(bodyJSON);

  expect(body.map((delivery) => delivery.id)).toStrictEqual(ids);
});

test('it reads one delivery with its payload', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 3 });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now - 60, exp: now + 300 });

  ctx.github.deliveries.seed({
    id: '9007199254740993',
    appID: 3,
    event: 'pull_request',
    payload: { action: 'opened' },
  });

  const response = await fetch('https://api.github.com/app/hook/deliveries/9007199254740993', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  const text = await response.text();

  expect(text).toStartWith('{"id":9007199254740993,');

  expect(JSON.parse(text)).toMatchObject({
    event: 'pull_request',
    request: { payload: { action: 'opened' } },
  });
});

test('it answers 404 for the delivery of another app', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 3 });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now - 60, exp: now + 300 });

  ctx.github.apps.seed({ id: 4 });
  ctx.github.deliveries.seed({ id: '5', appID: 4 });

  const response = await fetch('https://api.github.com/app/hook/deliveries/5', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  expect(response.status).toBe(404);
});

test.each([['/app/hook/deliveries'], ['/app/hook/deliveries/1']])(
  'it answers 401 to %s with no app JWT',
  async (path) => {
    setupTest();

    const response = await fetch(`https://api.github.com${path}`);

    expect(response.status).toBe(401);
  },
);

test('#seed counts a delivery id past one that a seed took', () => {
  const ctx = setupTest();

  ctx.github.apps.seed({ id: 3 });
  ctx.github.deliveries.seed({ id: '1', appID: 3 });

  expect(ctx.github.deliveries.seed({ appID: 3 }).id).toBe('2');
});

test.each([
  ['an unknown app', { appID: 9 }],
  ['an id that is no number', { appID: 3, id: 'abc' }],
])('#seed refuses a delivery with %s', (_title, seed) => {
  const ctx = setupTest();

  ctx.github.apps.seed({ id: 3 });

  expect(() => ctx.github.deliveries.seed(seed)).toThrow();
});
