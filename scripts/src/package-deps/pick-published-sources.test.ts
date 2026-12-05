import { expect, test } from 'bun:test';
import { pickPublishedSources } from './pick-published-sources.ts';

function setupTest() {
  return {
    paths: [
      'src/run.ts',
      'src/run.test.ts',
      'src/test-utils/seed.ts',
      'src/types.d.ts',
      'src/notes.md',
      'bench/run.ts',
      'index.js',
    ],
  };
}

test('it picks the source under a listed folder and leaves out an excluded path', () => {
  const ctx = setupTest();

  const picked = pickPublishedSources(
    { files: ['src', '!src/**/*.test.ts', '!src/test-utils', 'index.js'] },
    ctx.paths,
  );

  expect(picked).toStrictEqual(['src/run.ts', 'index.js']);
});

test('it keeps a test-utils file that the files list publishes', () => {
  const ctx = setupTest();
  const picked = pickPublishedSources({ files: ['src', '!src/**/*.test.ts'] }, ctx.paths);

  expect(picked).toStrictEqual(['src/run.ts', 'src/test-utils/seed.ts']);
});

test('it reads dist in the files list as the source that builds it', () => {
  const ctx = setupTest();
  const picked = pickPublishedSources({ files: ['dist'] }, [...ctx.paths, 'dist/run.js']);

  expect(picked).toStrictEqual(['src/run.ts', 'src/run.test.ts', 'src/test-utils/seed.ts']);
});
