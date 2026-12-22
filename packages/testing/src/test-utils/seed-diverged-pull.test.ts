import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../github/create-fake-github.ts';
import { seedDivergedPull } from './seed-diverged-pull.ts';

test('it seeds a pull request whose base moved on after it opened', () => {
  const github = createFakeGitHub();
  const seeded = seedDivergedPull(github);
  const commit = github.commits.read({ repo: 'acme/kiln', sha: seeded.base });

  expect([seeded.pull.baseSHA, commit?.files]).toStrictEqual([
    commit?.parents[0],
    { 'README.md': '# kiln\n', 'fire.ts': 'hot\n' },
  ]);
});
