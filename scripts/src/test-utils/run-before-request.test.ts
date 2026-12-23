import { expect, test } from 'bun:test';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { network } from './mocks/network.ts';
import { runBeforeRequest } from './run-before-request.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it runs the act before GitHub answers the request', async () => {
  const ctx = setupTest();

  runBeforeRequest(ctx.github, 'GET /repos/example/a', () => {
    ctx.github.repos.seed({ fullName: 'example/a' });
  });

  const response = await fetch('https://api.github.com/repos/example/a');

  expect(response.status).toBe(200);
});

test('it runs the act for the first request to the endpoint only', async () => {
  const ctx = setupTest();
  const seen: number[] = [];

  runBeforeRequest(ctx.github, 'GET /repos/example/a', () => {
    seen.push(ctx.github.requests.length);
  });

  await fetch('https://api.github.com/repos/example/b');
  await fetch('https://api.github.com/repos/example/a?page=2');
  await fetch('https://api.github.com/repos/example/a');

  expect(seen).toStrictEqual([2]);
});
