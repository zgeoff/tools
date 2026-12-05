import { expect, test } from 'bun:test';
import { pickCheckedFiles } from './pick-checked-files.ts';

test.each<{ title: string; path: string; files: string[] }>([
  {
    title: 'a TypeScript file in a folder',
    path: 'packages/kettle/src/boil.ts',
    files: ['packages/kettle/src/boil.ts'],
  },
  {
    title: 'a TSX file in a folder',
    path: 'packages/kettle/src/view.tsx',
    files: ['packages/kettle/src/view.tsx'],
  },
  { title: 'a file outside the folders', path: 'packages/urn/src/boil.ts', files: [] },
  { title: 'a test file', path: 'packages/kettle/src/boil.test.ts', files: [] },
  { title: 'a TSX test file', path: 'packages/kettle/src/view.test.tsx', files: [] },
  {
    title: 'a test utility',
    path: 'packages/kettle/src/test-utils/build-water.ts',
    files: [],
  },
  { title: 'a skipped file', path: 'packages/kettle/src/names.ts', files: [] },
  { title: 'a JavaScript file', path: 'packages/kettle/src/boil.js', files: [] },
])('it picks $files for $title', (row) => {
  const files = pickCheckedFiles([row.path], ['packages/kettle'], ['packages/kettle/src/names.ts']);

  expect(files).toStrictEqual(row.files);
});
