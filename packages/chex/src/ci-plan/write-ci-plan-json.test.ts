import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readOptionalText } from '@zgeoff/std';
import { writeCIPlanJSON } from './write-ci-plan-json.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, '.test-write-ci-plan-json-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  await mkdir(join(directory, '.github'));

  const output: string[] = [];

  const writeOutput = (text: string) => {
    output.push(text);
  };

  return {
    directory,
    output,
    run: () => writeCIPlanJSON({ cwd: directory, readText: readOptionalText, writeOutput }),
  };
}

test('it prints the plan as one line of JSON and exits 0', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'package.json'),
    '{"scripts":{"lint":"x","test":"y","boundaries":"z"}}',
  );

  await writeFile(
    join(ctx.directory, '.github', 'ci.yml'),
    'scripts: [lint, boundaries]\nnode-version: 24\nslow-tests:\n  images: always\n',
  );

  const exitCode = await ctx.run();

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 0,
    output: [
      '{"scripts":["lint","boundaries"],"nodeVersion":"24","timeoutMinutes":20,"slowTests":{"images":"always"}}\n',
    ],
  });
});

test('it prints the standard plan for a repo with no file and no package.json', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.run();

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 0,
    output: ['{"scripts":[],"nodeVersion":null,"timeoutMinutes":20,"slowTests":{}}\n'],
  });
});

test('it prints each error as an error annotation and exits 1', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'package.json'), '{"scripts":{"lint":"x"}}');
  await writeFile(join(ctx.directory, '.github', 'ci.yml'), 'retries: 3\nscripts: [build, lint]\n');

  const exitCode = await ctx.run();

  expect(exitCode).toBe(1);
  expect(ctx.output).toHaveLength(2);
  expect(ctx.output).toSatisfyAll((line: string) => line.startsWith('::error::'));
});
