import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { readStepScriptPaths, stepScriptSets } from './read-step-script-paths.ts';
import type { StepScriptSet } from './read-step-script-paths.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-read-step-script-paths-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const source = join(directory, 'source');
  const readSourceFile = (path: string) => readFile(join(source, path), 'utf8');
  const root = join(import.meta.dir, '../../..');

  const readWorkflowScripts = async (workflow: string) => {
    const text = await readFile(join(root, '.github/workflows', workflow), 'utf8');

    const step = z.object({ run: z.string().optional() });
    const job = z.object({ steps: z.array(step).optional() });
    const parsed = z.object({ jobs: z.record(z.string(), job) }).parse(Bun.YAML.parse(text));

    const manifest: unknown = await Bun.file(join(root, 'package.json')).json();

    const pkg = z.object({ scripts: z.record(z.string(), z.string()) }).parse(manifest);

    const paths = new Set<string>();

    for (const item of Object.values(parsed.jobs).flatMap((entry) => entry.steps ?? [])) {
      const run = item.run?.trim() ?? '';
      const alias = /^bun run --silent (?<alias>ci:\S+)$/u.exec(run)?.groups?.['alias'];
      const command = alias === undefined ? run : (pkg.scripts[alias] ?? '');

      const path = /^(?:bun|bash) (?:"\$RUNNER_TEMP\/tools\/)?(?<path>scripts\/src\/[^"\s]+)/u.exec(
        command,
      )?.groups?.['path'];

      if (path !== undefined) {
        paths.add(path);
      }
    }

    return [...paths];
  };

  return { source, readSourceFile, readWorkflowScripts };
}

test('it lists each entry and every file it imports', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.source, {
    'scripts/kettle/boil.ts': [
      "import { $ } from 'bun';",
      "import { readFile } from 'node:fs/promises';",
      "import type { Kettle } from './types.ts';",
      "import { pour } from '../../sync/cup/pour.ts';",
      '',
    ].join('\n'),
    'scripts/kettle/types.ts': 'export interface Kettle {}\n',
    'sync/cup/pour.ts': "export { fill as pour } from './fill.ts';\n",
    'sync/cup/fill.ts': 'export const fill = 1;\n',
    'scripts/kettle/whistle.sh': "#!/usr/bin/env bash\nimport './not-a-module.ts'\n",
  });

  const paths = await readStepScriptPaths(
    ['scripts/kettle/boil.ts', 'scripts/kettle/whistle.sh'],
    ctx.readSourceFile,
  );

  expect(paths).toStrictEqual([
    'scripts/kettle/boil.ts',
    'scripts/kettle/whistle.sh',
    'sync/cup/pour.ts',
    'sync/cup/fill.ts',
  ]);
});

test('it reads a file that two files import once', async () => {
  const ctx = await setupTest();

  const read: string[] = [];

  await writeTreeFiles(ctx.source, {
    'scripts/kettle/boil.ts': "import './shared.ts';\nimport './pour.ts';\n",
    'scripts/kettle/pour.ts': "import './shared.ts';\n",
    'scripts/kettle/shared.ts': 'export {};\n',
  });

  await readStepScriptPaths(['scripts/kettle/boil.ts'], (path) => {
    read.push(path);

    return ctx.readSourceFile(path);
  });

  expect(read).toStrictEqual([
    'scripts/kettle/boil.ts',
    'scripts/kettle/shared.ts',
    'scripts/kettle/pour.ts',
  ]);
});

test('it reads the imports of a bin entry that starts with a shebang line', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.source, {
    'packages/kettle/src/cli.ts': "#!/usr/bin/env bun\nimport './boil.ts';\n",
    'packages/kettle/src/boil.ts': 'export {};\n',
  });

  const paths = await readStepScriptPaths(['packages/kettle/src/cli.ts'], ctx.readSourceFile);

  expect(paths).toStrictEqual(['packages/kettle/src/cli.ts', 'packages/kettle/src/boil.ts']);
});

test('it refuses a step script that imports a package, which no caller installs', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.source, {
    'scripts/kettle/boil.ts': "import { match } from 'ts-pattern';\n",
  });

  const reading = readStepScriptPaths(['scripts/kettle/boil.ts'], ctx.readSourceFile);

  await expect(reading).rejects.toThrow(
    'scripts/kettle/boil.ts imports the package ts-pattern, which a downloaded step script cannot install',
  );
});

test.each<[StepScriptSet, string]>([
  ['audit-fix', 'audit-fix.yml'],
  ['breaking-change', 'breaking-change.yml'],
  ['bun-checks', 'bun-checks.yml'],
  ['checks', 'checks.yml'],
  ['paths-changed', 'paths-changed.yml'],
  ['pick-tests', 'pick-tests.yml'],
  ['release', 'release-please.yml'],
  ['repo-sync', 'repo-sync.yml'],
  ['repo-sync-guard', 'repo-sync-guard.yml'],
  ['pr-body-check', 'pr-body-check.yml'],
  ['pr-title-check', 'pr-title-check.yml'],
  ['npm-publish', 'npm-publish.yml'],
  ['release-assets', 'release-assets.yml'],
  ['pr-gate', 'pr-gate.yml'],
])('it lists in the %s set exactly the scripts that %s runs', async (set, workflow) => {
  const ctx = await setupTest();
  const run = await ctx.readWorkflowScripts(workflow);

  expect(run).not.toBeEmpty();
  expect([...stepScriptSets[set]].map(String).toSorted()).toStrictEqual(run.toSorted());
});

test('it resolves every workflow entry and its imports within the selected sources', async () => {
  const root = join(import.meta.dir, '../../..');

  const paths = await readStepScriptPaths(Object.values(stepScriptSets).flat(), (path) =>
    readFile(join(root, path), 'utf8'),
  );

  expect(paths).toIncludeAllMembers([
    'scripts/src/pick-tests/read-push-facts.ts',
    'scripts/src/paths-changed/run-path-match.ts',
    'packages/chex/src/output/write-step-outputs.ts',
  ]);

  expect(paths.filter((path) => !/^(?:scripts|packages\/[^/]+)\/src\//u.test(path))).toStrictEqual(
    [],
  );
});
