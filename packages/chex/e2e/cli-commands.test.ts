import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveProgram } from '@zgeoff/rig/e2e';
import { createStubBin } from '@zgeoff/testing/bin';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv } from '@zgeoff/testing/git';
import { run } from '@zgeoff/testing/process';
import { $ } from 'bun';
import { buildInitGuardHooks } from '../src/test-utils/build-init-guard-hooks.ts';
import { commitAllFiles } from '../src/test-utils/commit-all-files.ts';
import { linkCommitlint } from '../src/test-utils/link-commitlint.ts';

// The repo has an origin and a feature branch, as a pushed branch does.
async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('chex-cli-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);
  const repo = join(directory, 'repo');
  const origin = join(directory, 'upstream.git');

  await $`git init --quiet --bare --initial-branch=main ${origin}`.env({ ...env });
  await $`git init --quiet --initial-branch=main ${repo}`.env({ ...env });
  await $`git commit --quiet --allow-empty -m ${'chore: start the repo'}`.cwd(repo).env({ ...env });
  await $`git remote add origin ${origin}`.cwd(repo).env({ ...env });
  await $`git push --quiet -u origin main`.cwd(repo).env({ ...env });
  await $`git switch --quiet -c feature`.cwd(repo).env({ ...env });

  const chex = await resolveProgram('chex');

  return {
    repo,
    env,
    runChex: async (
      args: readonly string[],
      stepEnv: Readonly<Record<string, string>> = {},
      input?: string,
    ) => {
      const result = await run(chex.command, {
        args,
        cwd: repo,
        env: { ...env, ...stepEnv },
        ...(input === undefined ? {} : { input }),
      });

      return { ...result, lastLine: result.stdout.trimEnd().split('\n').at(-1) };
    },
  };
}

test('it prints cleared and exits 0 when the check passes', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, { 'README.md': '# Kettle\n\nThe kettle boils water.\n' });
  await commitAllFiles(ctx.repo, ctx.env, 'docs: add the readme');

  const result = await ctx.runChex(['prose']);

  expect({ exitCode: result.exitCode, lastLine: result.lastLine }).toStrictEqual({
    exitCode: 0,
    lastLine: 'cleared: prose',
  });
});

test('it prints each check of a list on its own line and exits 1 when one bounces', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, { 'README.md': '# Kettle\n\nRead the [guide](./guide.md).\n' });
  await commitAllFiles(ctx.repo, ctx.env, 'docs: add the readme');

  const result = await ctx.runChex(['length', 'links']);

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(/cleared: length\n[\s\S]*bounced: links\n$/u),
  });
});

test('it runs gh for pr and passes its output and exit code through', async () => {
  const ctx = await setupTest();

  await linkCommitlint(ctx.repo, join(import.meta.dir, '../../..'));

  const gh = createStubBin(join(ctx.repo, '..', 'gh-bin'), 'gh', {
    answers: [
      {
        args: ['pr', 'create'],
        exitCode: 3,
        stdout: 'https://github.com/example/repo/pull/7\n',
        stderr: 'a note on stderr\n',
      },
    ],
  });

  const body = '## Description\n\nA retry budget for uploads.\n';

  const result = await ctx.runChex(['pr', 'create', '-t', 'feat: add a retry', '-b', body], {
    PATH: `${join(ctx.repo, '..', 'gh-bin')}:${ctx.env['PATH']}`,
  });

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    calls: gh.readCalls().map((call) => call.argv),
  }).toStrictEqual({
    exitCode: 3,
    stdout: 'https://github.com/example/repo/pull/7\n',
    stderr: 'a note on stderr\n',
    calls: [['pr', 'create', '-t', 'feat: add a retry', '-b', body]],
  });
});

test('it reads the body for pr from stdin once and gives gh the same bytes', async () => {
  const ctx = await setupTest();

  await linkCommitlint(ctx.repo, join(import.meta.dir, '../../..'));

  const gh = createStubBin(join(ctx.repo, '..', 'gh-bin'), 'gh', { recordStdin: true });
  const body = '## Description\n\nA retry budget for uploads.\n';

  const result = await ctx.runChex(
    ['pr', 'create', '-t', 'feat: add a retry', '--body-file', '-'],
    { PATH: `${join(ctx.repo, '..', 'gh-bin')}:${ctx.env['PATH']}` },
    body,
  );

  expect({
    exitCode: result.exitCode,
    stderr: result.stderr,
    calls: gh.readCalls().map((call) => ({ argv: call.argv, stdin: call.stdin })),
  }).toStrictEqual({
    exitCode: 0,
    stderr: '',
    calls: [{ argv: ['pr', 'create', '-t', 'feat: add a retry', '--body-file', '-'], stdin: body }],
  });
});

test('it writes lefthook.yml and the check:docs script to disk for init', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'package.json': JSON.stringify({
      name: 'kettle',
      devDependencies: { '@zgeoff/chex': '0.1.0', '@zgeoff/diet': '0.1.2', '@zgeoff/rig': '0.0.2' },
    }),
  });

  const result = await ctx.runChex(['init']);
  const lefthook = await Bun.file(join(ctx.repo, 'lefthook.yml')).text();
  const packageJSON: unknown = await Bun.file(join(ctx.repo, 'package.json')).json();

  expect(result.exitCode).toBe(0);

  expect(lefthook).toBe(
    `extends:
  - node_modules/@zgeoff/chex/lefthook.yml
${buildInitGuardHooks()}`,
  );

  expect(packageJSON).toStrictEqual({
    name: 'kettle',
    devDependencies: { '@zgeoff/chex': '0.1.0', '@zgeoff/diet': '0.1.2', '@zgeoff/rig': '0.0.2' },
    scripts: { 'check:docs': 'chex prose length links readmes skill' },
  });
});

test('it writes the check plan of the repo to the step outputs for ci-plan', async () => {
  const ctx = await setupTest();

  const outputPath = join(ctx.repo, '..', 'output');

  await writeTreeFiles(ctx.repo, {
    'package.json': JSON.stringify({
      scripts: { lint: 'true', test: 'true', 'check:docs': 'chex prose links' },
    }),
  });

  const result = await ctx.runChex(['ci-plan'], {
    GITHUB_OUTPUT: outputPath,
    PART: 'static',
    SCRIPTS: 'lint test',
    LANE: '',
  });

  const output = await readFile(outputPath, 'utf8');

  expect({ exitCode: result.exitCode, output }).toStrictEqual({
    exitCode: 0,
    output: [
      'scripts= lint ',
      'static= lint ',
      'test= test ',
      'lanes=[]',
      'docs= prose links ',
      '',
    ].join('\n'),
  });
});

test('it exits 1 with an error annotation and writes no outputs when ci-plan lists a missing script', async () => {
  const ctx = await setupTest();

  const outputPath = join(ctx.repo, '..', 'output');

  await writeTreeFiles(ctx.repo, {
    'package.json': JSON.stringify({ scripts: { lint: 'true' } }),
  });

  const result = await ctx.runChex(['ci-plan'], {
    GITHUB_OUTPUT: outputPath,
    PART: 'static',
    SCRIPTS: 'missing',
    LANE: '',
  });

  const wroteOutputs = await Bun.file(outputPath).exists();

  expect({ exitCode: result.exitCode, stdout: result.stdout, wroteOutputs }).toStrictEqual({
    exitCode: 1,
    stdout:
      '::error::package.json defines no script named: missing. Pass the scripts input, or set the BUN_CHECK_SCRIPTS repo variable, to change the list.\n',
    wroteOutputs: false,
  });
});

test.each([
  {
    title: 'refuses a whole-repo typecheck outside CI',
    script: 'typecheck',
    args: [],
    env: {},
    ran: null,
  },
  {
    title: 'runs a whole-repo typecheck in CI',
    script: 'typecheck',
    args: [],
    env: { CI: 'true' },
    ran: 'ran-tsgo in . with --noEmit',
  },
  {
    title: 'runs a whole-repo typecheck with the override',
    script: 'typecheck',
    args: [],
    env: { CHEX_ALLOW_CI_ONLY: '1' },
    ran: 'ran-tsgo in . with --noEmit',
  },
  {
    title: 'runs a typecheck filtered to one package in the folder of that package',
    script: 'typecheck',
    args: ['--filter', 'spout'],
    env: {},
    ran: 'ran-tsgo in libs/spout with --noEmit',
  },
  {
    title: 'refuses a typecheck filtered with a glob that selects every package',
    script: 'typecheck',
    args: ['--filter', '*'],
    env: {},
    ran: null,
  },
  {
    title: 'refuses a whole-repo lint outside CI',
    script: 'lint',
    args: [],
    env: {},
    ran: null,
  },
  {
    title: 'refuses a lint of the repo root by its full path',
    script: 'lint',
    args: ['$PWD'],
    env: {},
    ran: null,
  },
  {
    title: 'runs a lint of named files',
    script: 'lint',
    args: ['src/pour.ts'],
    env: {},
    ran: 'ran-oxlint in . with src/pour.ts',
  },
])('it $title for a script that starts with chex ci-only', async (row) => {
  const ctx = await setupTest();
  const chex = await resolveProgram('chex');

  const lint = `${chex.command.join(' ')} ci-only lint -- oxlint`;
  const typecheck = `${chex.command.join(' ')} ci-only typecheck -- tsgo --noEmit`;

  // A stand-in for a tool that rejects a package filter and says where it ran.
  const toolStub = [
    '#!/bin/sh',
    'for arg in "$@"; do',
    '  case "$arg" in --filter*|-F*) echo "unknown option $arg" >&2; exit 5;; esac',
    'done',
    'echo "ran-NAME in $(realpath --relative-to="$ROOT" "$PWD") with $*"',
  ].join('\n');

  await writeTreeFiles(ctx.repo, {
    'package.json': JSON.stringify({
      workspaces: ['libs/*'],
      scripts: { lint, typecheck },
    }),
    'libs/spout/package.json': JSON.stringify({ name: 'spout' }),
    'src/pour.ts': 'export {};\n',
  });

  createStubBin(join(ctx.repo, 'node_modules/.bin'), 'oxlint', {
    script: toolStub.replace('NAME', 'oxlint'),
  });

  createStubBin(join(ctx.repo, 'node_modules/.bin'), 'tsgo', {
    script: toolStub.replace('NAME', 'tsgo'),
  });

  const result = await run(
    [
      process.execPath,
      'run',
      row.script,
      ...row.args.map((arg) => (arg === '$PWD' ? ctx.repo : arg)),
    ],
    {
      cwd: ctx.repo,
      env: { ...ctx.env, ROOT: ctx.repo, CI: '', CHEX_ALLOW_CI_ONLY: '', ...row.env },
    },
  );

  expect({
    exitCode: result.exitCode,
    ran: result.stdout.split('\n').find((line) => line.startsWith('ran-')) ?? null,
    refused: result.stderr.includes(`${row.script} runs on the whole repo only in CI`),
  }).toStrictEqual({
    exitCode: row.ran === null ? 1 : 0,
    ran: row.ran,
    refused: row.ran === null,
  });
});

test('it refuses the tracked shell scripts chex.config.ts does not allow', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'chex.config.ts':
      "export default { shellScripts: { allowed: { 'deploy/brew.sh': 'runs with no Bun', 'gone.sh': 'kept' } } };\n",
    'deploy/brew.sh': 'echo brew\n',
    'bin/pour': '#!/usr/bin/env bash\necho pour\n',
  });

  await commitAllFiles(ctx.repo, ctx.env, 'chore: add the scripts');

  const result = await ctx.runChex(['shell-scripts']);

  expect(result).toMatchObject({
    exitCode: 1,
    stderr: '',
    stdout: expect.stringMatching(
      /^bin\/pour is a shell script, .*\n.*lists gone\.sh, which names no tracked shell script\..*\nbounced: shell-scripts\n$/u,
    ),
  });
});
