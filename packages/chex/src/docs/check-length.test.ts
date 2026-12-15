import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';

async function setupTest() {
  const outsideDirectory = await mkdtemp(
    join(tmpdir(), readRunFolderPrefix('check-length-outside-')),
  );

  onTestFinished(() => rm(outsideDirectory, { recursive: true, force: true }));

  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('check-length-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  // A pre-push hook in a linked worktree exports GIT_DIR, which would point git init and the
  // script's git calls at the real repository.
  const env = {
    PATH: process.env['PATH'],
    HOME: directory,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };

  await $`git init -q`.cwd(directory).env(env).quiet();

  const scriptPath = fileURLToPath(new URL('check-length.sh', import.meta.url));

  const writeText = async (path: string, text: string) => {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), text);
  };

  const run = (...args: readonly string[]) =>
    $`bash ${scriptPath} ${args}`.cwd(directory).env(env).nothrow().quiet();

  return { outsideDirectory, directory, writeText, run };
}

test('it passes a 100-line root README with the target warning', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(100));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 100 lines, over the front page README target of 80 (limit 150; warning)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it passes a 101-line root README with the threshold warning', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(101));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 101 lines, over the front page README warning threshold of 100 (target 80, limit 150; warning)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it fails when the root README is over the front page limit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(151));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'README.md: 151 lines, over the front page README limit of 150 (target 80; error)\n' +
      '\n' +
      'check-length: 1 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it passes a 150-line root README with the threshold warning', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(150));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 150 lines, over the front page README warning threshold of 100 (target 80, limit 150; warning)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it warns and passes when a README is over its target but within its limit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(81));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 81 lines, over the front page README target of 80 (limit 150; warning)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it holds a README under packages/ to the package limit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('packages/parser/README.md', '- The tool reads one file.\n'.repeat(200));
  await ctx.writeText('packages/runner/README.md', '- The tool reads one file.\n'.repeat(201));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'packages/parser/README.md: 200 lines, over the package README target of 80 (limit 200; warning)\n' +
      'packages/runner/README.md: 201 lines, over the package README limit of 200 (target 80; error)\n' +
      '\n' +
      'check-length: 2 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it fails a folder README over 70 lines', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(10));
  await ctx.writeText('kernel/README.md', '- The tool reads one file.\n'.repeat(71));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'README.md: 10 lines (front page README; target 80, limit 150)\n' +
      'kernel/README.md: 71 lines, over the folder README limit of 70 (target 60; error)\n' +
      '\n' +
      'check-length: 2 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it holds a README of a package in each standard folder to the package limit', async () => {
  const ctx = await setupTest();

  const folders = ['adapters', 'apps', 'libs', 'modules', 'services', 'testing'];

  for (const folder of folders) {
    await ctx.writeText(`${folder}/parser/README.md`, '- The tool reads one file.\n'.repeat(81));
  }

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: `${folders
      .map(
        (folder) =>
          `${folder}/parser/README.md: 81 lines, over the package README target of 80 (limit 200; warning)\n`,
      )
      .join('')}\ncheck-length: 6 READMEs, 0 over the line limit\n`,
    stderr: '',
  });
});

test('it holds a README below a package folder to the folder limit', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'packages/parser/fixtures/README.md',
    '- The tool reads one file.\n'.repeat(71),
  );

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'packages/parser/fixtures/README.md: 71 lines, over the folder README limit of 70 (target 60; error)\n' +
      '\n' +
      'check-length: 1 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it holds a README beside a public package.json outside packages/ to the folder limit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('tools/lint/package.json', '{ "name": "lint" }\n');
  await ctx.writeText('tools/lint/README.md', '- The tool reads one file.\n'.repeat(71));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'tools/lint/README.md: 71 lines, over the folder README limit of 70 (target 60; error)\n' +
      '\n' +
      'check-length: 1 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it holds a spike README under docs/design to the folder limit and its results.md to no cap', async () => {
  const ctx = await setupTest();

  await ctx.writeText(
    'docs/design/sync/spikes/cold-start/README.md',
    '- The tool reads one file.\n'.repeat(71),
  );

  await ctx.writeText(
    'docs/design/sync/spikes/cold-start/results.md',
    '- The tool reads one file.\n'.repeat(251),
  );

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'docs/design/sync/spikes/cold-start/README.md: 71 lines, over the folder README limit of 70 (target 60; error)\n' +
      '\n' +
      'check-length: 1 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it accepts --package and ignores it', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(151));

  const result = await ctx.run('--package', 'README.md', '--package', 'missing/README.md');

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'README.md: 151 lines, over the front page README limit of 150 (target 80; error)\n' +
      '\n' +
      'check-length: 1 READMEs, 1 over the line limit\n',
    stderr:
      "check-length: --package is deprecated and ignored; a README's limit comes from its path\n" +
      "check-length: --package is deprecated and ignored; a README's limit comes from its path\n",
  });
});

test('it warns and passes when a docs file is over its cap', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(10));
  await ctx.writeText('docs/architecture/overview.md', '- The tool reads one file.\n'.repeat(251));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 10 lines (front page README; target 80, limit 150)\n' +
      'docs/architecture/overview.md: 251 lines, over the docs cap of 250 (warning: cut points, then split at a concept boundary)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it holds a runbook to a cap of 300 lines', async () => {
  const ctx = await setupTest();

  await ctx.writeText('docs/runbooks/operations.md', '- The tool reads one file.\n'.repeat(300));
  await ctx.writeText('docs/runbooks/releasing.md', '- The tool reads one file.\n'.repeat(301));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'docs/runbooks/releasing.md: 301 lines, over the docs cap of 300 (warning: cut points, then split at a concept boundary)\n' +
      '\n' +
      'check-length: 0 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it holds a design doc to a cap of 400 lines', async () => {
  const ctx = await setupTest();

  await ctx.writeText('docs/design/sync.md', '- The tool reads one file.\n'.repeat(300));
  await ctx.writeText('docs/design/cache/eviction.md', '- The tool reads one file.\n'.repeat(401));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'docs/design/cache/eviction.md: 401 lines, over the docs cap of 400 (warning: cut points, then split at a concept boundary)\n' +
      '\n' +
      'check-length: 0 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it reads docs/README.md as a doc, not as a README', async () => {
  const ctx = await setupTest();

  await ctx.writeText('docs/README.md', '- The tool reads one file.\n'.repeat(100));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '\ncheck-length: 0 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it passes when every README and doc is under its limit and cap', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(50));
  await ctx.writeText('docs/guides/setup.md', '- The tool reads one file.\n'.repeat(250));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 50 lines (front page README; target 80, limit 150)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it checks a README whose path is not ASCII', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(10));
  await ctx.writeText('café/README.md', '- The tool reads one file.\n'.repeat(71));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout:
      'README.md: 10 lines (front page README; target 80, limit 150)\n' +
      'café/README.md: 71 lines, over the folder README limit of 70 (target 60; error)\n' +
      '\n' +
      'check-length: 2 READMEs, 1 over the line limit\n',
    stderr: '',
  });
});

test('it holds no README under a skills folder to a README limit', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(10));
  await ctx.writeText('.agents/skills/demo/README.md', '- The tool reads one file.\n'.repeat(71));
  await ctx.writeText('.claude/skills/other/README.md', '- The tool reads one file.\n'.repeat(71));

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout:
      'README.md: 10 lines (front page README; target 80, limit 150)\n' +
      '\n' +
      'check-length: 1 READMEs, 0 over the line limit\n',
    stderr: '',
  });
});

test('it passes a doc with a banned word, since the prose check owns the words', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '- The tool reads one file.\n'.repeat(10));
  await ctx.writeText('docs/overview.md', 'The cache is load-bearing.\n');

  const result = await ctx.run();

  expect(result.exitCode).toBe(0);
});

test('it exits 2 and checks nothing when git cannot list the files', async () => {
  const ctx = await setupTest();

  await ctx.writeText('README.md', '# Kettle\n');
  await ctx.writeText('.git/index', 'not an index');

  const result = await ctx.run();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: expect.stringContaining('check-length: git ls-files failed, so no file was checked\n'),
  });
});

test('it exits 2 and asks for a git work tree when run outside one', async () => {
  const ctx = await setupTest();

  const scriptPath = fileURLToPath(new URL('check-length.sh', import.meta.url));

  const result = await $`bash ${scriptPath}`
    .cwd(ctx.outsideDirectory)
    .env({ PATH: process.env['PATH'], HOME: ctx.outsideDirectory })
    .nothrow()
    .quiet();

  expect({ exitCode: result.exitCode, stderr: result.stderr.toString() }).toStrictEqual({
    exitCode: 2,
    stderr: 'check-length: run it inside a git work tree, because it lists the files with git\n',
  });
});
