import { expect, test } from 'bun:test';
import { runPackageDepsCheck } from './run-package-deps-check.ts';

function setupTest() {
  const output: string[] = [];
  const errors: string[] = [];

  return {
    output,
    errors,
    options: {
      readJSON: (path: string) =>
        path === 'package.json'
          ? Promise.resolve({ workspaces: ['packages/*'] })
          : Promise.resolve({
              name: '@acme/ledger',
              files: ['src'],
              devDependencies: { zod: '1.0.0' },
            }),
      readMatchingFolders: () => Promise.resolve(['packages/ledger']),
      readSources: (_folder: string, pick: (paths: readonly string[]) => readonly string[]) =>
        Promise.resolve(
          pick(['src/run.ts', 'bench/run.ts']).map((path) => ({
            path,
            text: "import { z } from 'zod';",
          })),
        ),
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
  const ctx = setupTest();

  const exitCode = await runPackageDepsCheck(ctx.options);

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: [
      'package-deps: @acme/ledger: src/run.ts imports zod, which is only in devDependencies; move it to dependencies (packages/ledger)\n',
    ],
  });
});

test('it exits 0 and reads no source of a private package', async () => {
  const ctx = setupTest();
  const reads: string[] = [];

  const exitCode = await runPackageDepsCheck({
    ...ctx.options,
    readJSON: (path) =>
      path === 'package.json'
        ? Promise.resolve({ workspaces: ['packages/*'] })
        : Promise.resolve({ name: '@acme/ledger', private: true }),
    readSources: (folder) => {
      reads.push(folder);

      return Promise.resolve([]);
    },
  });

  expect({ exitCode, output: ctx.output, reads }).toStrictEqual({
    exitCode: 0,
    output: [],
    reads: [],
  });
});

test('it exits 2 when a manifest cannot be read', async () => {
  const ctx = setupTest();

  const exitCode = await runPackageDepsCheck({
    ...ctx.options,
    readJSON: () => Promise.reject(new Error('no such file')),
  });

  expect({ exitCode, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    errors: ['package-deps: no such file\n'],
  });
});
