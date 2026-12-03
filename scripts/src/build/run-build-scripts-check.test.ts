import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { runBuildScriptsCheck } from './run-build-scripts-check.ts';

function setupTest(files: Readonly<Record<string, string>>) {
  const output: string[] = [];
  const errors: string[] = [];

  const run = () =>
    runBuildScriptsCheck({
      readText: (path) =>
        path in files
          ? Promise.resolve(files[path] ?? '')
          : Promise.reject(new Error(`no file at ${path}`)),
      writeOutput: (text) => {
        output.push(text);
      },
      writeError: (text) => {
        errors.push(text);
      },
    });

  return { output, errors, run };
}

test('it exits 1 and prints each fault', async () => {
  const ctx = setupTest({
    'package.json': JSON.stringify({ scripts: { prepare: 'bun run build' } }),
    'lefthook.yml': 'pre-push:\n  jobs: []\n',
  });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(1);

  expect(ctx.output[0]).toBe(
    'build-scripts: prepare runs a build (bun run build); bun install must build no package, so remove it\n',
  );
});

test("it exits 0 on this repo's package.json and lefthook.yml", async () => {
  const root = join(import.meta.dir, '../../..');

  const manifestText = await Bun.file(join(root, 'package.json')).text();
  const lefthookText = await Bun.file(join(root, 'lefthook.yml')).text();

  const ctx = setupTest({ 'package.json': manifestText, 'lefthook.yml': lefthookText });

  const exitCode = await ctx.run();

  expect({ exitCode, output: ctx.output }).toStrictEqual({ exitCode: 0, output: [] });
});

test('it exits 2 when a file cannot be read', async () => {
  const ctx = setupTest({ 'package.json': '{}' });

  const exitCode = await ctx.run();

  expect({ exitCode, errors: ctx.errors }).toStrictEqual({
    exitCode: 2,
    errors: ['build-scripts: no file at lefthook.yml\n'],
  });
});
