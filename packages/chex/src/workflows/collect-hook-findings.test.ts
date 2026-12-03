import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createGitCommit, readGitEnv, runGit } from '@zgeoff/testing/git';
import { runProgram } from '../program/run-program.ts';
import { buildMovedRepoFiles } from '../test-utils/build-moved-repo-files.ts';
import { runWorkflowsCheck } from './run-workflows-check.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('hook-findings-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);

  await runGit(directory, env, ['init', '--quiet']);

  return {
    commit: (files: Readonly<Record<string, string>>) => createGitCommit(directory, env, files),
    runCheck: (paths: readonly string[]) =>
      runWorkflowsCheck({ cwd: directory, env, paths, profile: undefined, runProgram }),
  };
}

test.each([
  [
    'runs a script that ci.yml does not list',
    'bun run boundaries',
    /^hook-check-missing-in-ci: the pre-push hook runs the script boundaries/u,
  ],
  ['runs a script as bun <script>', 'bun boundaries', /runs the script boundaries/u],
  [
    'names chex in an argument of a script',
    'bun run boundaries chex',
    /runs the script boundaries/u,
  ],
  [
    'runs a script that adds a command of its own to a shared check',
    'bun run proseplus',
    /runs the script proseplus/u,
  ],
])('it fails hook-check-missing-in-ci when the hook %s', async (_title, command, message) => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    'package.json': JSON.stringify({
      scripts: {
        typecheck: 'tsgo',
        test: 'bun test',
        boundaries: 'x',
        proseplus: 'chex prose && bun scripts/extra.ts',
      },
    }),
    'lefthook.yml': `pre-push:\n  jobs:\n    - name: bounds\n      run: ${command}\n`,
  });

  expect(ctx.runCheck([])).toStrictEqual([
    expect.objectContaining({ message: expect.stringMatching(message) }),
  ]);
});

test.each([
  ['a script that ci.yml lists', 'scripts: [typecheck, boundaries]\n', 'bun run boundaries'],
  ['a script that runs a shared check', '', 'bun run prose'],
  ['a script that runs two shared checks', '', 'bun run docs'],
  ['a chex command', '', 'bun x --no-install chex prose'],
  ['bun test', '', 'bun test --bail'],
  ['a file through bun', '', 'bun scripts/verify.ts'],
  ['a file through bun run', '', 'bun run scripts/verify.ts'],
])('it passes hook-check-missing-in-ci when the hook runs %s', async (_title, ciText, command) => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/ci.yml': `${ciText}slow-tests:\n  e2e: always\n`,
    'package.json': JSON.stringify({
      scripts: {
        typecheck: 'tsgo',
        test: 'bun test',
        boundaries: 'x',
        prose: 'chex prose',
        docs: 'bun x chex prose && chex length',
      },
    }),
    'lefthook.yml': `pre-push:\n  jobs:\n    - name: bounds\n      run: ${command}\n`,
  });

  expect(ctx.runCheck([])).toStrictEqual([]);
});

test('it reads the pre-push hook from lefthook.yaml', async () => {
  const ctx = await setupTest();

  const { 'lefthook.yml': _, ...files } = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    'package.json': JSON.stringify({
      scripts: { typecheck: 'tsgo', test: 'bun test', boundaries: 'x' },
    }),
    'lefthook.yaml': 'pre-push:\n  jobs:\n    - name: bounds\n      run: bun run boundaries\n',
  });

  expect(ctx.runCheck([])).toStrictEqual([
    {
      path: 'lefthook.yaml',
      line: 4,
      message: expect.stringMatching(/^hook-check-missing-in-ci: /u),
    },
  ]);
});

test('it reports hook-check-missing-in-ci at the line of the lefthook command', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    'package.json': JSON.stringify({
      scripts: { typecheck: 'tsgo', test: 'bun test', boundaries: 'x' },
    }),
    'lefthook.yml': 'pre-push:\n  commands:\n    bounds:\n      run: bun run boundaries\n',
  });

  expect(ctx.runCheck([])).toStrictEqual([
    {
      path: 'lefthook.yml',
      line: 4,
      message: expect.stringMatching(/^hook-check-missing-in-ci: /u),
    },
  ]);
});

test('it turns off hook-check-missing-in-ci with a comment above the command', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    'package.json': JSON.stringify({
      scripts: { typecheck: 'tsgo', test: 'bun test', boundaries: 'x' },
    }),
    'lefthook.yml':
      'pre-push:\n  commands:\n    bounds:\n      # chex-allow hook-check-missing-in-ci: CI runs it in the lint job\n      run: bun run boundaries\n',
  });

  expect(ctx.runCheck([])).toStrictEqual([]);
});

test.each([
  ['only ci.yml', ['.github/ci.yml']],
  ['only package.json', ['package.json']],
  ['only lefthook.yml', ['lefthook.yml']],
  ['only a workflow', ['.github/workflows/pr.yml']],
])(
  'it checks the main run and the hook of a moved repo when the paths are %s',
  async (_title, paths) => {
    const ctx = await setupTest();

    await ctx.commit({
      ...buildMovedRepoFiles(),
      '.github/ci.yml': 'slow-tests:\n  e2e: always\n  other: daily\n',
      'package.json': JSON.stringify({
        scripts: { typecheck: 'tsgo', test: 'bun test', boundaries: 'x' },
      }),
      'lefthook.yml': 'pre-push:\n  jobs:\n    - name: bounds\n      run: bun run boundaries\n',
    });

    expect(ctx.runCheck(paths).map((finding) => finding.message.split(':')[0])).toStrictEqual([
      'main-run-shape',
      'hook-check-missing-in-ci',
    ]);
  },
);

test('it checks only the named workflow in a repo that has not moved', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    '.github/workflows/lint.yml':
      'on: workflow_dispatch\njobs:\n  lint:\n    runs-on: ubuntu-latest\n    steps:\n      - run: bun run lint\n',
    '.github/workflows/test.yml':
      'on: workflow_dispatch\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: bun run test\n',
  });

  expect(ctx.runCheck(['.github/workflows/lint.yml'])).toStrictEqual([
    {
      path: '.github/workflows/lint.yml',
      line: 3,
      message: 'job lint sets no timeout-minutes',
    },
  ]);
});
