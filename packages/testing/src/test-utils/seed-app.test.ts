import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../github/create-fake-github.ts';
import { seedApp } from './seed-app.ts';

test('it seeds an app that is installed on one of two repos, and signs as it', () => {
  const github = createFakeGitHub();
  const seeded = seedApp(github);

  expect([github.installations.read(7)?.repos, seeded.headers]).toStrictEqual([
    ['acme/kiln'],
    { authorization: expect.stringMatching(/^Bearer .+\..+\..+$/u) },
  ]);
});
