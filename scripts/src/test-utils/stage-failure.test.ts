import { expect, test } from 'bun:test';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { network } from './mocks/network.ts';
import { stageFailure } from './stage-failure.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it answers a request to the endpoint with the status, and leaves others alone', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/a' });
  ctx.github.repos.seed({ fullName: 'example/b' });

  stageFailure(ctx.github, 'GET /repos/example/a', 503);

  const staged = await fetch('https://api.github.com/repos/example/a?page=2');
  const other = await fetch('https://api.github.com/repos/example/b');

  expect([staged.status, other.status]).toStrictEqual([503, 200]);
});

test('it keeps the refusal of a request that GitHub refuses', async () => {
  const ctx = setupTest();

  stageFailure(ctx.github, 'GET /repos/example/a', 503);

  const response = await fetch('https://api.github.com/repos/example/a');

  expect(response.status).toBe(404);
});
