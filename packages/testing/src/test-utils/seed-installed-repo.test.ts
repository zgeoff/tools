import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../github/create-fake-github.ts';
import { seedInstalledRepo } from './seed-installed-repo.ts';

test('it seeds a repo with an app installed on it and a token', () => {
  const github = createFakeGitHub();
  const seeded = seedInstalledRepo(github);

  expect([
    github.tokens.read('ghs_potter')?.installationID,
    github.installations.read(7)?.appID,
    github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha,
  ]).toStrictEqual([7, seeded.app.id, seeded.head]);
});
