import { expect, test } from 'bun:test';
import { runSyncRegistryCheck } from './run-sync-registry-check.ts';

function setupTest(files: Record<string, string>) {
  const output: string[] = [];
  const errors: string[] = [];

  const run = () =>
    runSyncRegistryCheck({
      readText: (path) => {
        const text = files[path];

        return text === undefined ? Promise.reject(new Error(`no ${path}`)) : Promise.resolve(text);
      },
      writeOutput: (text) => {
        output.push(text);
      },
      writeError: (text) => {
        errors.push(text);
      },
    });

  return { output, errors, run };
}

test('it returns 0 for a registry that fits the manifest', async () => {
  const ctx = setupTest({
    'sync/manifest.json': JSON.stringify([
      {
        name: 'workflow-pr',
        description: 'PR',
        optIn: true,
        files: [{ source: 'c', target: 'd' }],
      },
    ]),
    'sync/repos.json': '{"example/a":{"central":false,"include":["workflow-pr"],"skip":[]}}',
  });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(0);
  expect(ctx.output).toStrictEqual([]);
});

test('it prints each fault and returns 1', async () => {
  const ctx = setupTest({
    'sync/manifest.json': JSON.stringify([
      { name: 'editorconfig', description: 'Config', files: [{ source: 'a', target: 'b' }] },
    ]),
    'sync/repos.json': '{"example/a":{"central":false,"include":["editorconfig"],"skip":[]}}',
  });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(1);

  expect(ctx.output).toStrictEqual([
    'example/a includes editorconfig, which is not an opt-in entry\n',
  ]);
});

test('it fails an entry that holds a build key', async () => {
  const ctx = setupTest({
    'sync/manifest.json': JSON.stringify([
      { name: 'editorconfig', description: 'Config', build: 'true', files: [] },
    ]),
    'sync/repos.json': '{}',
  });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(1);

  expect(ctx.output).toStrictEqual([
    'the entry editorconfig uses build, which the central sync does not run\n',
  ]);
});

test('it returns 2 for a registry that breaks its contract', async () => {
  const ctx = setupTest({ 'sync/manifest.json': '[]', 'sync/repos.json': '[]' });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(2);

  expect(ctx.errors).toStrictEqual([
    'sync-registry: the manifest or the registry breaks its contract\n',
  ]);
});

test('it returns 2 when a file cannot be read', async () => {
  const ctx = setupTest({ 'sync/manifest.json': '[]' });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(2);
  expect(ctx.errors).toStrictEqual(['sync-registry: no sync/repos.json\n']);
});

test('it returns 2 for a repo that includes an entry twice', async () => {
  const ctx = setupTest({
    'sync/manifest.json': JSON.stringify([
      { name: 'hook-start', description: 'Start', optIn: true, files: [] },
    ]),
    'sync/repos.json':
      '{"example/a":{"central":false,"include":["hook-start","hook-start"],"skip":[]}}',
  });

  const exitCode = await ctx.run();

  expect(exitCode).toBe(2);
});

test('it fails an entry that a repo lists in both include and skip', async () => {
  const ctx = setupTest({
    'sync/manifest.json': JSON.stringify([
      { name: 'hook-start', description: 'Start', optIn: true, files: [] },
    ]),
    'sync/repos.json':
      '{"example/a":{"central":false,"include":["hook-start"],"skip":["hook-start"]}}',
  });

  const exitCode = await ctx.run();

  expect([exitCode, ctx.output]).toStrictEqual([
    1,
    ['example/a lists hook-start in both include and skip\n'],
  ]);
});
