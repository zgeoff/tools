import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../github/create-fake-github.ts';
import { seedPrivateRepo } from './seed-private-repo.ts';

test('it seeds two private repos and an installation that reaches one', () => {
  const github = createFakeGitHub();

  seedPrivateRepo(github);

  expect([
    github.repos.list({ private: true }).map((repo) => repo.fullName),
    github.installations.read(7)?.repos,
  ]).toStrictEqual([['acme/kiln', 'acme/shed'], ['acme/kiln']]);
});
