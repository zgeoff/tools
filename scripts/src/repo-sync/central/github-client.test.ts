import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createGitHubClient, readJSON, readOptionalJSON, runGraphQL } from './github-client.ts';

function setupTest() {
  return { client: createGitHubClient({ token: 'ghs_tea', fetch }) };
}

test('it sends the token as a bearer credential', async () => {
  const ctx = setupTest();
  const seen: (string | null)[] = [];

  network.use(
    http.get('https://api.github.com/repos/example/a', (info) => {
      seen.push(info.request.headers.get('authorization'));

      return HttpResponse.json({ name: 'a' });
    }),
  );

  await readJSON(ctx.client, '/repos/example/a', z.object({ name: z.string() }));

  expect(seen).toStrictEqual(['Bearer ghs_tea']);
});

test('it returns null for a resource that answers 404', async () => {
  const ctx = setupTest();

  network.use(
    http.get('https://api.github.com/repos/example/a', () =>
      HttpResponse.json({}, { status: 404 }),
    ),
  );

  const found = await readOptionalJSON(ctx.client, '/repos/example/a', z.object({}));

  expect(found).toBeNull();
});

test('it throws for a resource that must exist and answers 500', async () => {
  const ctx = setupTest();

  network.use(
    http.get('https://api.github.com/repos/example/a', () =>
      HttpResponse.json({}, { status: 500 }),
    ),
  );

  const reading = readJSON(ctx.client, '/repos/example/a', z.object({}));

  await expect(reading).rejects.toThrow('answered 500');
});

test('it throws when GraphQL answers 200 with an errors list', async () => {
  const ctx = setupTest();

  network.use(
    http.post('https://api.github.com/graphql', () =>
      HttpResponse.json({ errors: [{ message: 'stale head' }] }),
    ),
  );

  const running = runGraphQL(ctx.client, 'mutation { x }', {});

  await expect(running).rejects.toThrow('stale head');
});
