import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runPathMatch } from '../paths-changed/run-path-match.ts';
import { isLockfileOrToolchainFile } from './is-lockfile-or-toolchain-file.ts';
import { isPinOnlyChange } from './is-pin-only-change.ts';
import { readPickBase } from './read-pick-base.ts';
import type { PushFacts, SlowTests } from './types.ts';

export interface PushFactsRequest {
  readonly repo: string;

  readonly sha: string;

  readonly checkout: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly slowTests: SlowTests;

  // Globs, besides the lockfiles, toolchain files and workflows, whose change runs every test.
  readonly extraRunAll: readonly string[];
}

export async function readPushFacts(request: Readonly<PushFactsRequest>): Promise<PushFacts> {
  const base = await readPickBase(request);

  if (base.kind === 'none') {
    return { kind: 'run-all', reason: base.reason };
  }

  const options = { cwd: request.checkout, env: request.env };

  // --no-renames lists a moved file's old path too, and -z leaves a path unquoted.
  const diff = await runCheckedCommand(
    request.runCommand,
    ['git', 'diff', '-z', '--name-only', '--no-renames', base.sha, request.sha],
    options,
  );

  const changedFiles = diff.stdout.split('\0').filter((file) => file !== '');

  const runAllReason = await readRunAllReason(request, base.sha, changedFiles);

  if (runAllReason !== null) {
    return { kind: 'run-all', reason: runAllReason };
  }

  const entries: [string, string[]][] = [];

  for (const [name, test] of Object.entries(request.slowTests)) {
    if (typeof test === 'string') {
      continue;
    }

    const pathMatches = await runPathMatch({
      paths: changedFiles,
      patterns: test.runWhenChanged,
      ...options,
      runCommand: request.runCommand,
    });

    entries.push([name, pathMatches.map((match) => `${match.path} matches ${match.pattern}`)]);
  }

  // fromEntries defines each name as an own property, which a name such as __proto__ needs.
  return { kind: 'diff', matches: Object.fromEntries(entries) };
}

const workflowFolder = '.github/workflows/';

async function readRunAllReason(
  request: Readonly<PushFactsRequest>,
  baseSha: string,
  changedFiles: readonly string[],
): Promise<string | null> {
  const fixed = changedFiles.find((file) => isLockfileOrToolchainFile(file));

  if (fixed !== undefined) {
    return `${fixed} changed, and every test builds on it`;
  }

  for (const file of changedFiles.filter((path) => path.startsWith(workflowFolder))) {
    if (!(await probePinOnlyWorkflow(request, baseSha, file))) {
      return `${file} changed by more than its zgeoff/tools pins`;
    }
  }

  const extra = await runPathMatch({
    paths: changedFiles,
    patterns: request.extraRunAll,
    cwd: request.checkout,
    env: request.env,
    runCommand: request.runCommand,
  });

  const [first] = extra;

  return first === undefined
    ? null
    : `${first.path} matches ${first.pattern}, which runs every test`;
}

async function probePinOnlyWorkflow(
  request: Readonly<PushFactsRequest>,
  baseSha: string,
  file: string,
): Promise<boolean> {
  const options = { cwd: request.checkout, env: request.env };

  const [before, after] = await Promise.all([
    request.runCommand(['git', 'show', `${baseSha}:${file}`], options),
    request.runCommand(['git', 'show', `${request.sha}:${file}`], options),
  ]);

  // A workflow added or removed has no other version to compare.
  if (before.exitCode !== 0 || after.exitCode !== 0) {
    return false;
  }

  return isPinOnlyChange(before.stdout, after.stdout);
}
