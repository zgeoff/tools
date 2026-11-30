import { expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// The project sits inside this repo so `extends` resolves @zgeoff/tsconfig through the
// workspace link in the root node_modules, the way a consumer's install resolves it.
async function setupTest(source: string) {
  const directory = await mkdtemp(join(import.meta.dir, '.test-'));

  await writeFile(
    join(directory, 'tsconfig.json'),
    JSON.stringify({ extends: '@zgeoff/tsconfig/react.json', include: ['index.ts'] }),
  );

  await writeFile(join(directory, 'index.ts'), source);

  return {
    tsc: join(import.meta.dir, '../../node_modules/.bin/tsc'),
    directory,
    async [Symbol.asyncDispose]() {
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test('it type-checks DOM code', async () => {
  await using project = await setupTest('export const body: HTMLElement = document.body;\n');

  const result = Bun.spawnSync([project.tsc, '-p', project.directory]);

  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toBe('');
});

test('it sets the automatic JSX runtime and the DOM libs', async () => {
  await using project = await setupTest('export {};\n');

  const result = Bun.spawnSync([project.tsc, '-p', project.directory, '--showConfig']);
  const config: unknown = JSON.parse(result.stdout.toString());

  expect(config).toMatchObject({
    compilerOptions: {
      jsx: 'react-jsx',
      lib: ['es2024', 'dom', 'dom.iterable'],
      strict: true,
    },
  });
});
