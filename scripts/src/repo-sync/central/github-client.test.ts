import { expect, test } from 'bun:test';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { stageFailure } from '../../test-utils/stage-failure.ts';
import { createGitHubClient, readJSON, readOptionalJSON, runGraphQL } from './github-client.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);
  github.tokens.seed({ token: 'ghp_tea', user: 'mira' });

  return { github, client: createGitHubClient({ token: 'ghp_tea', fetch }) };
}

test('it sends the token as a bearer credential', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/a', private: true });
  ctx.github.collaborators.seed({ repo: 'example/a', login: 'mira', permission: 'read' });

  const read = await readJSON(ctx.client, '/repos/example/a', z.object({ name: z.string() }));

  expect(read).toStrictEqual({ name: 'a' });

  expect(ctx.github.requests.map((request) => request.headers['authorization'])).toStrictEqual([
    'Bearer ghp_tea',
  ]);
});

test('it returns null for a resource that answers 404', async () => {
  const ctx = setupTest();

  const found = await readOptionalJSON(ctx.client, '/repos/example/a', z.object({}));

  expect(found).toBeNull();
});

test('it throws for a resource that must exist and answers 500', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/a' });

  stageFailure(ctx.github, 'GET /repos/example/a', 500);

  const reading = readJSON(ctx.client, '/repos/example/a', z.object({}));

  await expect(reading).rejects.toThrow('answered 500');
});

test('it throws when GraphQL answers 200 with an errors list', async () => {
  const ctx = setupTest();

  const running = runGraphQL(
    ctx.client,
    'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
    { input: { repositoryId: 'R_missing', refUpdates: [] } },
  );

  await expect(running).rejects.toMatchObject({
    status: 200,
    message: expect.stringContaining('R_missing'),
  });
});
