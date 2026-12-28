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
      '{"scripts":["lint","boundaries"],"nodeVersion":"24","timeoutMinutes":20,"slowTests":{"images":"always"},"imagePins":{}}\n',
    ],
  });
});

test('it prints an empty plan for a repo with no file and no package.json', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.run();

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 0,
    output: [
      '{"scripts":[],"nodeVersion":null,"timeoutMinutes":20,"slowTests":{},"imagePins":{}}\n',
    ],
  });
});

test('it prints each error as an error annotation line and exits 1', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'package.json'), '{"scripts":{"lint":"x"}}');
  await writeFile(join(ctx.directory, '.github', 'ci.yml'), 'retries: 3\nscripts: [build, lint]\n');

  const exitCode = await ctx.run();

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: [
      '::error::.github/ci.yml has the unknown key "retries"; remove it, or use one of scripts, node-version, timeout-minutes, slow-tests, image-pins.\n',
      '::error::.github/ci.yml lists "build", but package.json defines no script of that name; add the script or remove it from scripts.\n',
    ],
  });
});

test('it prints an error annotation for a malformed package.json and exits 1', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'package.json'), '{"scripts":');

  const exitCode = await ctx.run();

  expect({ exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: ['::error::package.json is not valid JSON; fix the syntax.\n'],
  });
});

test('it prints the plan on stdout of the chex command and exits 0', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'package.json'), '{"scripts":{"lint":"x"}}');
  await writeFile(join(ctx.directory, '.github', 'ci.yml'), 'timeout-minutes: 9\n');

  const child = Bun.spawn(['bun', join(import.meta.dir, '..', 'cli.ts'), 'ci-plan', '--json'], {
    cwd: ctx.directory,
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [stdout, exitCode] = await Promise.all([child.stdout.text(), child.exited]);

  expect({ exitCode, stdout }).toStrictEqual({
    exitCode: 0,
    stdout:
      '{"scripts":["lint"],"nodeVersion":null,"timeoutMinutes":9,"slowTests":{},"imagePins":{}}\n',
  });
});
