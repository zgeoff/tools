import { expect, test } from 'bun:test';
import { startStubServer } from '../server/start-stub-server.ts';
import { readAnswers } from './read-answers.ts';

test('it gives each status and body, with the base written as <api>', async () => {
  const api = startStubServer((request) => new Response(request.url, { status: 201 }));

  const answers = await readAnswers(api.url, ['/a', '/b']);

  expect(answers).toStrictEqual([
    [201, '<api>/a'],
    [201, '<api>/b'],
  ]);
});
