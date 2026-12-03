import { expect, test } from 'bun:test';
import { buildMovedRepoFiles } from './build-moved-repo-files.ts';

test('#buildMovedRepoFiles holds a pr.yml and a main.yml that parse as workflows', () => {
  const files = buildMovedRepoFiles();

  expect([
    Bun.YAML.parse(files['.github/workflows/pr.yml']),
    Bun.YAML.parse(files['.github/workflows/main.yml']),
  ]).toMatchObject([
    { name: 'PR', jobs: { pr: { needs: ['checks'] } } },
    { name: 'Main', jobs: { release: { environment: 'release' } } },
  ]);
});
