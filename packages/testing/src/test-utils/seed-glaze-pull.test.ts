import { expect, test } from 'bun:test';
import { createFakeGitHub } from '../github/create-fake-github.ts';
import { seedGlazePull } from './seed-glaze-pull.ts';

test('it opens a labelled pull request of the glaze branch', () => {
  const github = createFakeGitHub();

  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const pull = seedGlazePull(github);

  expect(pull).toMatchObject({ number: 1, head: 'glaze', labels: ['wet'] });
});
