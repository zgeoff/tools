import { join } from 'node:path';
import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import type { CommandResult, RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { pickVerdict } from './pick-verdict.ts';
import { readAgainstCommit } from './read-against-commit.ts';

export interface ApiComparison {
  // The repo's checkout at HEAD_SHA.
  readonly checkout: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly fileSystem: FileSystem;

  readonly runCommand: RunCommand;

  readonly writeOutput: (text: string) => void;
}

// The step reads COMPARE, AGAINST, BASE_SHA, BASE_REF, HEAD_SHA, TITLE and RUNNER_TEMP from its
// env, and runs the command in the checkout at HEAD_SHA. Returns the step's exit code.
export async function compareAPI(comparison: Readonly<ApiComparison>): Promise<number> {
  const env = readStepEnv(comparison.env);

  if (env === null) {
    comparison.writeOutput(
      '::error::the compare step needs COMPARE, AGAINST, BASE_SHA, BASE_REF, HEAD_SHA, TITLE and RUNNER_TEMP\n',
    );

    return 1;
  }

  const checkout = comparison.checkout;

  const against = await readAgainstCommit({
    against: env.against,
    baseSHA: env.baseSHA,
    headSHA: env.headSHA,
    checkout,
    env: comparison.env,
    runCommand: comparison.runCommand,
  });

  if (against === null) {
    comparison.writeOutput(`::error::AGAINST must be last-release or base, not ${env.against}\n`);

    return 1;
  }

  comparison.writeOutput(
    `comparing with ${against.sha}: ${against.reason} (base branch ${env.baseRef})\n`,
  );

  const work = join(env.runnerTemp, 'breaking-change');
  const tree = join(work, 'against');

  await comparison.fileSystem.removePath(work);
  await comparison.fileSystem.createDirectory(work);

  try {
    // The baseline runs and its tree goes before any command from the pull request runs, so
    // that code can't reach the tree or change what it printed.
    const before = await runBaseline(comparison, env, tree, against.sha);
    const head = await runHead(comparison, env);
    const diff = await readDiff(comparison, work, before, head);

    const verdict = pickVerdict({
      before,
      head,
      againstSHA: against.sha,
      title: env.title,
      diff,
    });

    comparison.writeOutput(verdict.message);

    return verdict.exitCode;
  } finally {
    await comparison.fileSystem.removePath(work);
  }
}

interface StepEnv {
  readonly compare: string;
  readonly against: string;
  readonly baseSHA: string;
  readonly baseRef: string;
  readonly headSHA: string;
  readonly title: string;
  readonly runnerTemp: string;
}

function readStepEnv(env: Readonly<Record<string, string | undefined>>): StepEnv | null {
  const compare = env['COMPARE'];
  const against = env['AGAINST'];
  const baseSHA = env['BASE_SHA'];
  const baseRef = env['BASE_REF'];
  const headSHA = env['HEAD_SHA'];
  const title = env['TITLE'];
  const runnerTemp = env['RUNNER_TEMP'];

  if (
    compare === undefined ||
    compare === '' ||
    against === undefined ||
    baseSHA === undefined ||
    baseSHA === '' ||
    baseRef === undefined ||
    headSHA === undefined ||
    headSHA === '' ||
    title === undefined ||
    runnerTemp === undefined ||
    runnerTemp === ''
  ) {
    return null;
  }

  return { compare, against, baseSHA, baseRef, headSHA, title, runnerTemp };
}

// Removing a tree that is already gone fails, which the caller has no use for.
async function runBaseline(
  comparison: Readonly<ApiComparison>,
  env: Readonly<StepEnv>,
  tree: string,
  againstSHA: string,
): Promise<CommandResult> {
  try {
    await runChecked(
      comparison,
      ['git', 'worktree', 'add', '--detach', tree, againstSHA],
      comparison.checkout,
    );

    await installDependencies(comparison, tree);

    return await comparison.runCommand(['bash', '-c', env.compare], {
      cwd: tree,
      env: comparison.env,
    });
  } finally {
    await removeWorktree(comparison, tree);
  }
}

async function runChecked(
  comparison: Readonly<ApiComparison>,
  argv: readonly string[],
  cwd: string,
): Promise<void> {
  const result = await comparison.runCommand(argv, { cwd, env: comparison.env });

  if (result.exitCode !== 0) {
    throw new Error(`${argv.join(' ')} exited with ${result.exitCode}: ${result.stderr.trim()}`);
  }
}

async function installDependencies(
  comparison: Readonly<ApiComparison>,
  folder: string,
): Promise<void> {
  const hasPackage = await comparison.fileSystem.probePath(join(folder, 'package.json'));

  if (hasPackage) {
    await runChecked(comparison, ['bun', 'install', '--frozen-lockfile'], folder);
  }
}

async function removeWorktree(comparison: Readonly<ApiComparison>, tree: string): Promise<void> {
  const options = { cwd: comparison.checkout, env: comparison.env };

  await comparison.runCommand(['git', 'worktree', 'remove', '--force', tree], options);
  await comparison.runCommand(['git', 'worktree', 'prune'], options);
}

async function runHead(
  comparison: Readonly<ApiComparison>,
  env: Readonly<StepEnv>,
): Promise<CommandResult> {
  await installDependencies(comparison, comparison.checkout);

  return comparison.runCommand(['bash', '-c', env.compare], {
    cwd: comparison.checkout,
    env: comparison.env,
  });
}

// A unified diff of the two outputs. It runs diff, not git, because git reads the checkout's
// config and hooks, which the pull request's commands may have changed. It writes the inputs to a
// folder made after both commands ran, since a command can leave files at a path it knew.
async function readDiff(
  comparison: Readonly<ApiComparison>,
  work: string,
  before: Readonly<CommandResult>,
  head: Readonly<CommandResult>,
): Promise<string> {
  const folder = join(work, 'diff');

  await comparison.fileSystem.removePath(folder);
  await comparison.fileSystem.createDirectory(folder);
  await comparison.fileSystem.writeText(join(folder, 'against.txt'), before.stdout);
  await comparison.fileSystem.writeText(join(folder, 'head.txt'), head.stdout);

  // Exit code 1 means the files differ, which a diff to show needs.
  const diff = await comparison.runCommand(
    ['diff', '-u', '--label', 'against', '--label', 'head', 'against.txt', 'head.txt'],
    { cwd: folder, env: comparison.env },
  );

  return diff.stdout;
}

if (import.meta.main) {
  process.exitCode = await compareAPI({
    checkout: process.cwd(),
    env: process.env,
    fileSystem: nodeFileSystem,
    runCommand,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
