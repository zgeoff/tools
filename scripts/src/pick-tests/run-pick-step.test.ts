import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { z } from 'zod';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { buildCommandStub } from '../test-utils/build-command-stub.ts';
import { runPickStep } from './run-pick-step.ts';
import type { ImagePins, SlowTests } from './types.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, readRunFolderPrefix('.test-pick-step-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const repo = join(directory, 'repo');
  const outputPath = join(directory, 'output');
  const env = readGitEnv(directory);

  const runsURL =
    '/repos/acme/app/actions/workflows/main.yml/runs?branch=main&event=push&status=success&per_page=1';

  const stub = buildCommandStub();

  // Git and bash run for real; chex and gh answer from the stub.
  const commands = {
    ...stub,
    runCommand: (argv: readonly string[], options: Parameters<typeof runCommand>[1]) =>
      argv[0] === 'git' || argv[0] === 'bash'
        ? runCommand(argv, options)
        : stub.runCommand(argv, options),
  };

  const output: string[] = [];

  await mkdir(repo);
  await writeFile(outputPath, '');
  await runGit(repo, env, ['init', '-q', '-b', 'main']);

  const commit = async (files: Readonly<Record<string, string>>) => {
    await writeTreeFiles(repo, files);
    await runGit(repo, env, ['add', '-A']);
    await runGit(repo, env, ['commit', '-q', '-m', 'change']);

    const revision = await runGit(repo, env, ['rev-parse', 'HEAD']);

    return revision.trim();
  };

  const answerPlan = (tests: SlowTests | undefined, imagePins?: ImagePins) => {
    const plan = tests === undefined ? { scripts: [] } : { slowTests: tests, imagePins };

    stub.answer(['bun', 'x', '@acme/chex@1.0.0', 'ci-plan', '--json'], {
      exitCode: 0,
      stdout: JSON.stringify(plan),
      stderr: '',
    });
  };

  const answerRuns = (stdout: string, exitCode = 0) => {
    stub.answer(['gh', 'api', runsURL], {
      exitCode,
      stdout,
      stderr: exitCode === 0 ? '' : 'HTTP 502',
    });
  };

  const answerBase = (sha: string, repository = 'acme/app') => {
    answerRuns(
      JSON.stringify({ workflow_runs: [{ head_sha: sha, repository: { full_name: repository } }] }),
    );
  };

  const runStep = async (stepEnv: Readonly<Record<string, string>>) => {
    const exitCode = await runPickStep({
      env: {
        ...env,
        REPO: 'acme/app',
        CHECKOUT: repo,
        CHEX: '@acme/chex@1.0.0',
        GITHUB_OUTPUT: outputPath,
        ...stepEnv,
      },
      fileSystem: nodeFileSystem,
      runCommand: commands.runCommand,
      writeOutput: (text) => {
        output.push(text);
      },
    });

    const written = await readFile(outputPath, 'utf8');

    const line = written.split('\n').find((candidate) => candidate.startsWith('runs='));
    const runsText = line === undefined ? null : line.slice('runs='.length);

    const runs =
      runsText === null ? null : z.record(z.string(), z.boolean()).parse(JSON.parse(runsText));

    return { exitCode, runs, runsText };
  };

  const slowTests = {
    image: 'always',
    e2e: { runWhenChanged: ['e2e/**', 'src/server.ts'] },
    audit: 'daily',
    docs: { runWhenChanged: ['docs/**'] },
  } satisfies SlowTests;

  const sha1 = '1'.repeat(40);
  const sha2 = '2'.repeat(40);
  const everyTestButDaily = { image: true, e2e: true, audit: false, docs: true };
  const pinned = 'zgeoff/tools/.github/workflows/bun-checks.yml';

  const workflowWithPin = (sha: string, extra: string) =>
    `jobs:\n  a:\n    uses: ${pinned}@${sha}\n${extra}`;

  // A push whose base commit holds a docs file and a source file, and whose head commit changes the
  // files given.
  const commitPush = async (changed: Readonly<Record<string, string>>) => {
    const base = await commit({ 'docs/a.md': 'a\n', 'src/main.ts': '1\n', 'e2e/x.ts': '1\n' });
    const head = await commit(changed);

    answerPlan(slowTests);
    answerBase(base);

    return { base, head };
  };

  // A plan that lists the app image of stack.yaml as an image pin, and not the store image.
  const answerPinPlan = () => {
    answerPlan(
      {
        deploy: 'always',
        build: 'always-except-image-pins',
        stack: { runWhenChanged: ['stack.yaml'] },
        app: { runWhenChanged: ['src/**'] },
      },
      { 'stack.yaml': [String.raw`^app: example\.com/app:(\w+)$`] },
    );
  };

  // A commit on a branch that main never merges, so it is no ancestor of main's head.
  const commitOnSideBranch = async (files: Readonly<Record<string, string>>) => {
    await runGit(repo, env, ['checkout', '-q', '-b', 'side']);

    const side = await commit(files);

    await runGit(repo, env, ['checkout', '-q', 'main']);

    return side;
  };

  return {
    commit,
    commitPush,
    commitOnSideBranch,
    makeExecutable: (path: string) => chmod(join(repo, path), 0o755),
    answerPinPlan,
    slowTests,
    sha1,
    sha2,
    everyTestButDaily,
    workflowWithPin,
    answerPlan,
    answerRuns,
    answerBase,
    runStep,
    output,
    stub,
  };
}

test('it runs a run-when-changed test whose path a changed file matches, and an always test', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'e2e/x.ts': '2\n' });

  const head = pushed.head;

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.exitCode).toBe(0);
  expect(result.runs).toStrictEqual({ image: true, e2e: true, audit: false, docs: false });
});

test('it matches a path pattern across slashes', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'e2e/deep/er/x.ts': '2\n' });

  const head = pushed.head;

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ image: true, e2e: true, audit: false, docs: false });
});

test('it matches a single star across slashes, as bash does', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/deep/er/x.ts': '2\n' });

  const head = pushed.head;

  ctx.answerPlan({ app: { runWhenChanged: ['src/*.ts'] } });

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ app: true });
});

test('it diffs against the base run commit, not the parent of the pushed commit', async () => {
  const ctx = await setupTest();
  const base = await ctx.commit({ 'docs/a.md': 'a\n', 'src/main.ts': '1\n' });

  await ctx.commit({ 'docs/a.md': '2\n' });

  const head = await ctx.commit({ 'src/main.ts': '2\n' });

  ctx.answerPlan(ctx.slowTests);
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ image: true, e2e: false, audit: false, docs: true });
});

test('it leaves a run-when-changed test off when no changed file matches', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const head = pushed.head;

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ image: true, e2e: false, audit: false, docs: false });
});

test('it never runs a daily test on a push, even when a file it lists changed', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'docs/a.md': '2\n' });

  const head = pushed.head;

  ctx.answerPlan({ audit: { runWhenChanged: ['docs/**'] }, nightly: 'daily' });

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ audit: true, nightly: false });
});

test('it runs every test but the daily ones when no push run has passed', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const head = pushed.head;

  ctx.answerRuns(JSON.stringify({ workflow_runs: [] }));

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs every test but the daily ones when the runs API fails', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const head = pushed.head;

  ctx.answerRuns('', 1);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs every test but the daily ones when the base run belongs to another repo', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const base = pushed.base;
  const head = pushed.head;

  ctx.answerBase(base, 'someone/else');

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs every test but the daily ones when the base is not an ancestor of the commit', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const head = pushed.head;

  const side = await ctx.commitOnSideBranch({ 'docs/side.md': 'x\n' });

  ctx.answerBase(side);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test.each([
  ['a workflow file', '.github/workflows/ci.yml'],
  ['a bun lockfile', 'bun.lock'],
  ['a nested package lockfile', 'packages/web/package-lock.json'],
  ['a Cargo lockfile', 'crates/a/Cargo.lock'],
  ['a Cargo manifest', 'Cargo.toml'],
  ['a go module file', 'svc/go.mod'],
  ['a go checksum file', 'svc/go.sum'],
  ['a flake lockfile', 'flake.lock'],
  ['a bun version file', '.bun-version'],
  ['a node version file', 'web/.nvmrc'],
  ['a tool versions file', '.tool-versions'],
  ['a rust toolchain file', 'rust-toolchain'],
  ['a rust toolchain toml', 'rust-toolchain.toml'],
])('it runs every test but the daily ones when %s changed', async (_label, path) => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ [path]: 'changed\n' });

  const head = pushed.head;

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it leaves a file that only resembles a lockfile name out of the run-all files', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'docs/bun.lock.md': 'x\n' });

  const head = pushed.head;

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ image: true, e2e: false, audit: false, docs: true });
});

test('it skips the run-all rule for a workflow change that only moves zgeoff/tools pins', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    '.github/workflows/pr.yml': ctx.workflowWithPin(ctx.sha1, '    with: {}\n'),
    'e2e/x.ts': '1\n',
  });

  const head = await ctx.commit({
    '.github/workflows/pr.yml': ctx.workflowWithPin(ctx.sha2, '    with: {}\n'),
  });

  ctx.answerPlan(ctx.slowTests);
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ image: true, e2e: false, audit: false, docs: false });
});

test('it runs every test when a workflow change moves a pin and edits anything else', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    '.github/workflows/pr.yml': ctx.workflowWithPin(ctx.sha1, '    with: {}\n'),
  });

  const head = await ctx.commit({
    '.github/workflows/pr.yml': ctx.workflowWithPin(ctx.sha2, '    with: { a: 1 }\n'),
  });

  ctx.answerPlan(ctx.slowTests);
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs every test when a workflow moves the pin of another repo', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    '.github/workflows/pr.yml': `uses: other/tools/.github/workflows/a.yml@${ctx.sha1}\n`,
  });

  const head = await ctx.commit({
    '.github/workflows/pr.yml': `uses: other/tools/.github/workflows/a.yml@${ctx.sha2}\n`,
  });

  ctx.answerPlan(ctx.slowTests);
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs every test when a new workflow file is added', async () => {
  const ctx = await setupTest();

  const pushed = await ctx.commitPush({
    '.github/workflows/new.yml': ctx.workflowWithPin(ctx.sha1, ''),
  });

  const head = pushed.head;

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs every test when a changed file matches an EXTRA_RUN_ALL glob', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'scripts/src/a/b.ts': 'x\n' });

  const head = pushed.head;

  const result = await ctx.runStep({
    EVENT: 'push',
    SHA: head,
    EXTRA_RUN_ALL: 'scripts/** sync/**',
  });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it ignores EXTRA_RUN_ALL globs that no changed file matches', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const head = pushed.head;

  const result = await ctx.runStep({
    EVENT: 'push',
    SHA: head,
    EXTRA_RUN_ALL: 'scripts/** sync/**',
  });

  expect(result.runs).toStrictEqual({ image: true, e2e: false, audit: false, docs: false });
});

test('it runs every test, daily ones included, on the schedule', async () => {
  const ctx = await setupTest();

  ctx.answerPlan(ctx.slowTests);

  const result = await ctx.runStep({ EVENT: 'schedule', SHA: ctx.sha1 });

  expect(result.runs).toStrictEqual({ image: true, e2e: true, audit: true, docs: true });
  expect(ctx.stub.calls.map((call) => call[0])).not.toContain('gh');
});

test('it runs every test but the daily ones on a dispatch with an empty ONLY', async () => {
  const ctx = await setupTest();

  ctx.answerPlan(ctx.slowTests);

  const result = await ctx.runStep({ EVENT: 'workflow_dispatch', SHA: ctx.sha1, ONLY: '' });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it runs exactly the tests a dispatch names, a daily test included', async () => {
  const ctx = await setupTest();

  ctx.answerPlan(ctx.slowTests);

  const result = await ctx.runStep({
    EVENT: 'workflow_dispatch',
    SHA: ctx.sha1,
    ONLY: 'audit docs',
  });

  expect(result.runs).toStrictEqual({ image: false, e2e: false, audit: true, docs: true });
});

test('it fails with an error annotation when a dispatch names a test that slow-tests lacks', async () => {
  const ctx = await setupTest();

  ctx.answerPlan(ctx.slowTests);

  const result = await ctx.runStep({
    EVENT: 'workflow_dispatch',
    SHA: ctx.sha1,
    ONLY: 'docs nope',
  });

  expect(result.exitCode).toBe(1);
  expect(result.runs).toBeNull();
  expect(ctx.output.join('')).toStartWith('::error::only names nope');
});

test('it runs every test but the daily ones on any other event', async () => {
  const ctx = await setupTest();

  ctx.answerPlan(ctx.slowTests);

  const result = await ctx.runStep({ EVENT: 'merge_group', SHA: ctx.sha1 });

  expect(result.runs).toStrictEqual(ctx.everyTestButDaily);
});

test('it writes an empty object when the plan has no slow tests', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'src/main.ts': '2\n' });

  const head = pushed.head;

  ctx.answerPlan(undefined);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.exitCode).toBe(0);
  expect(result.runs).toStrictEqual({});
});

test('it prints one line for each test with the reason', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'e2e/x.ts': '2\n' });

  const head = pushed.head;

  await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(ctx.output).toStrictEqual([
    'image: true (it always runs)\n',
    'e2e: true (e2e/x.ts matches e2e/**)\n',
    'audit: false (a daily test runs on the schedule)\n',
    'docs: false (no changed file matches its paths)\n',
  ]);
});

test('it fails when the step lacks a required variable', async () => {
  const ctx = await setupTest();
  const result = await ctx.runStep({ EVENT: '', SHA: ctx.sha1 });

  expect(result.exitCode).toBe(1);
  expect(ctx.output).toStrictEqual(['::error::the pick step needs EVENT\n']);
});

test('it keeps a test named __proto__ in the runs output', async () => {
  const ctx = await setupTest();

  ctx.stub.answer(['bun', 'x', '@acme/chex@1.0.0', 'ci-plan', '--json'], {
    exitCode: 0,
    stdout: '{"slowTests":{"__proto__":"always"}}',
    stderr: '',
  });

  const result = await ctx.runStep({ EVENT: 'schedule', SHA: ctx.sha1 });

  expect(result.runsText).toBe('{"__proto__":true}');
});

test('it passes on the annotations of a failed chex run and fails', async () => {
  const ctx = await setupTest();

  ctx.stub.answer(['bun', 'x', '@acme/chex@1.0.0', 'ci-plan', '--json'], {
    exitCode: 1,
    stdout: '::error file=.github/ci.yml::slow-tests entry e2e is not understood\n',
    stderr: '',
  });

  const result = await ctx.runStep({ EVENT: 'push', SHA: ctx.sha1 });

  expect(result.exitCode).toBe(1);

  expect(ctx.output).toStrictEqual([
    '::error file=.github/ci.yml::slow-tests entry e2e is not understood\n',
    '::error::chex ci-plan exited with 1: \n',
  ]);
});

test('it keeps a file name with a line break on one log line', async () => {
  const ctx = await setupTest();
  const pushed = await ctx.commitPush({ 'docs/first\nsecond.md': '2\n' });

  const head = pushed.head;

  await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(ctx.output).toContain('docs: true (docs/first\\x0asecond.md matches docs/**)\n');
});

test('it runs only the always tests when nothing but a listed image pin changed', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n',
  });

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:two\nstore: example.com/store:one\n',
  });

  ctx.answerPinPlan();
  ctx.answerBase(base);

  await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(ctx.output).toStrictEqual([
    'deploy: true (it always runs)\n',
    'build: false (only image pins changed, in stack.yaml)\n',
    'stack: false (only image pins changed, in stack.yaml)\n',
    'app: false (only image pins changed, in stack.yaml)\n',
  ]);
});

test('it runs the tests of an earlier commit that no run passed on beside an image pin', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n',
    'src/a.ts': '1\n',
  });

  await ctx.commit({ 'src/a.ts': '2\n' });

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:two\nstore: example.com/store:one\n',
  });

  ctx.answerPinPlan();
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: true, stack: true, app: true });
});

test('it runs the tests of a stack file whose unlisted image moved beside an image pin', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n',
  });

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:two\nstore: example.com/store:two\n',
  });

  ctx.answerPinPlan();
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: true, stack: true, app: false });
});

test.each([
  ['skips the other tests when only the listed pin of a lockfile moved', 'kit@2\nzod@1\n', false],
  ['runs every test when another line of the lockfile moved too', 'kit@2\nzod@2\n', true],
])('it %s', async (_label, lock, isRunAll) => {
  const ctx = await setupTest();
  const base = await ctx.commit({ 'bun.lock': 'kit@1\nzod@1\n' });
  const head = await ctx.commit({ 'bun.lock': lock });

  ctx.answerPlan(
    { deploy: 'always', build: 'always-except-image-pins', app: { runWhenChanged: ['src/**'] } },
    { 'bun.lock': [String.raw`^kit@(\d+)$`] },
  );

  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: isRunAll, app: isRunAll });
});

test('it runs every test for an image pin when no push run has passed', async () => {
  const ctx = await setupTest();

  await ctx.commit({ 'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n' });

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:two\nstore: example.com/store:one\n',
  });

  ctx.answerPinPlan();
  ctx.answerRuns('{"workflow_runs":[]}');

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: true, stack: true, app: true });
});

test('it treats a stack file that is new since the base as more than an image pin', async () => {
  const ctx = await setupTest();
  const base = await ctx.commit({ 'docs/a.md': 'a\n' });

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n',
  });

  ctx.answerPinPlan();
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: true, stack: true, app: false });
});

test('it treats a stack file whose mode changed beside its pin as more than an image pin', async () => {
  const ctx = await setupTest();

  const base = await ctx.commit({
    'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n',
  });

  await ctx.makeExecutable('stack.yaml');

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:two\nstore: example.com/store:one\n',
  });

  ctx.answerPinPlan();
  ctx.answerBase(base);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: true, stack: true, app: false });
});

test('it runs an always-except-image-pins test when nothing changed since the base', async () => {
  const ctx = await setupTest();

  const head = await ctx.commit({
    'stack.yaml': 'app: example.com/app:one\nstore: example.com/store:one\n',
  });

  ctx.answerPinPlan();
  ctx.answerBase(head);

  const result = await ctx.runStep({ EVENT: 'push', SHA: head });

  expect(result.runs).toStrictEqual({ deploy: true, build: true, stack: false, app: false });
});

test('it fails when the plan holds image pins it cannot read', async () => {
  const ctx = await setupTest();

  ctx.stub.answer(['bun', 'x', '@acme/chex@1.0.0', 'ci-plan', '--json'], {
    exitCode: 0,
    stdout: '{"slowTests":{},"imagePins":{"stack.yaml":"image"}}',
    stderr: '',
  });

  const result = await ctx.runStep({ EVENT: 'push', SHA: ctx.sha1 });

  expect({ exitCode: result.exitCode, output: ctx.output }).toStrictEqual({
    exitCode: 1,
    output: ['::error::imagePins in the plan is not understood\n'],
  });
});
