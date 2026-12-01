import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readImportEdges } from './read-import-edges.ts';

async function setupTest() {
  const repoRoot = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-import-edges-')));

  onTestFinished(() => rm(repoRoot, { recursive: true, force: true }));

  return { repoRoot };
}

test('it reads the imports between tracked files, through a workspace package export', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repoRoot, {
    'packages/oven/package.json': JSON.stringify({
      name: '@bakery/oven',
      exports: { './test-utils': './src/test-utils/index.ts' },
    }),
    'packages/oven/src/test-utils/index.ts': "export { buildLoaf } from './build-loaf';\n",
    'packages/oven/src/test-utils/build-loaf.ts': 'export const buildLoaf = () => 1;\n',
    'packages/till/src/pay.test.ts':
      "import { buildLoaf } from '@bakery/oven/test-utils';\nimport { join } from 'node:path';\n",
  });

  await mkdir(join(ctx.repoRoot, 'node_modules/@bakery'), { recursive: true });
  await symlink('../../packages/oven', join(ctx.repoRoot, 'node_modules/@bakery/oven'));

  const edges = await readImportEdges(ctx.repoRoot, [
    'packages/oven/src/test-utils/index.ts',
    'packages/oven/src/test-utils/build-loaf.ts',
    'packages/till/src/pay.test.ts',
  ]);

  expect(edges).toIncludeSameMembers([
    {
      importer: 'packages/oven/src/test-utils/index.ts',
      imported: 'packages/oven/src/test-utils/build-loaf.ts',
    },
    {
      importer: 'packages/till/src/pay.test.ts',
      imported: 'packages/oven/src/test-utils/index.ts',
    },
  ]);
});

test('it reads the imports of a TSX file that the scanner refuses', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repoRoot, {
    'src/shelf.tsx':
      'import { Loaf } from \'./loaf\';\nexport const Shelf = (props: object) => <Loaf {...props} key="a" />;\n',
    'src/loaf.tsx': 'export const Loaf = () => null;\n',
  });

  const edges = await readImportEdges(ctx.repoRoot, ['src/shelf.tsx', 'src/loaf.tsx']);

  expect(edges).toStrictEqual([{ importer: 'src/shelf.tsx', imported: 'src/loaf.tsx' }]);
});
