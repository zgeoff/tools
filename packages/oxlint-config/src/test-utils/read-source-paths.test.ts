import { expect, test } from 'bun:test';
import { createLintTree } from './create-lint-tree.ts';
import { readSourcePaths } from './read-source-paths.ts';

test('it lists the source files under a folder from the directory, without node_modules', async () => {
  const directory = await createLintTree(
    {
      'src/pots/kettle.ts': '',
      'src/mug.tsx': '',
      'src/notes.md': '',
      'src/node_modules/tea/index.js': '',
      'spoon.ts': '',
    },
    {},
  );

  const paths = await readSourcePaths(directory, 'src');

  expect(paths).toStrictEqual(['src/mug.tsx', 'src/pots/kettle.ts']);
});

test('it returns a file target as it is', async () => {
  const directory = await createLintTree({ 'src/mug.ts': '', 'src/pan.ts': '' }, {});
  const paths = await readSourcePaths(directory, './src/mug.ts');

  expect(paths).toStrictEqual(['src/mug.ts']);
});
