import { expect, test } from 'bun:test';
import { runPackageDepsCheck } from './run-package-deps-check.ts';

function setupTest(manifest: unknown) {
  const output: string[] = [];
  const errors: string[] = [];

  return {
    output,
    errors,
    options: {
      readJSON: (path: string) =>
        path === 'package.json'
          ? Promise.resolve({ workspaces: ['packages/*'] })
          : Promise.resolve(manifest),
      readMatchingFolders: () => Promise.resolve(['packages/ledger']),
      readSources: () =>
        Promise.resolve([{ path: 'src/run.ts', text: "import { z } from 'zod';" }]),
      writeOutput: (text: string) => {
        output.push(text);
      },
      writeError: (text: string) => {
        errors.push(text);
      },
    },
  };
}

test('it exits 1 and names the import and the package folder', async () => {
  const ctx = setupTest({ name: '@acme/ledger', devDependencies: { zod: '1.0.0' } });

  const exitCode = await runPackageDepsCheck(ctx.options);

  expect(exitCode).toBe(1);

  expect(ctx.output).toStrictEqual([
    'package-deps: @acme/ledger: src/run.ts imports zod, which is only in devDependencies; move it to dependencies (packages/ledger)\n',
  ]);
});

test('it exits 0 and prints nothing when every import is a dependency', async () => {
  const ctx = setupTest({ name: '@acme/ledger', dependencies: { zod: '1.0.0' } });

  const exitCode = await runPackageDepsCheck(ctx.options);

  expect(exitCode).toBe(0);
  expect(ctx.output).toStrictEqual([]);
});

test('it exits 2 when a manifest cannot be read', async () => {
  const ctx = setupTest({});

  const exitCode = await runPackageDepsCheck({
    ...ctx.options,
    readJSON: () => Promise.reject(new Error('no such file')),
  });

  expect(exitCode).toBe(2);
  expect(ctx.errors).toStrictEqual(['package-deps: no such file\n']);
});
