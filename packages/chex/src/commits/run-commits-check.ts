import type { RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';
import { readPushedRanges } from '../push/read-pushed-ranges.ts';
import { readPushedRefsInput } from '../push/read-pushed-refs-input.ts';
import { formatCommitLines } from './format-commit-lines.ts';
import { lintCommitMessage } from './lint-commit-message.ts';
import { readCommitlint } from './read-commitlint.ts';
import type { CommitRange } from './read-range-commits.ts';
import { readRangeCommits } from './read-range-commits.ts';

export interface CommitsCheckOptions {
  readonly cwd: string;

  readonly ranges: readonly CommitRange[];

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly commitlint: string;
  readonly config: string;

  readonly runProgram: RunProgram;
}

export function runCommitsCheck(options: Readonly<CommitsCheckOptions>): string[] {
  return readBranchCommits(options).flatMap((commit) =>
    lintCommitMessage(options, commit.message).map(
      (problem) => `commit ${commit.hash}: ${problem}`,
    ),
  );
}

interface Commit {
  readonly hash: string;
  readonly message: string;
}

// A merge commit carries the message git wrote, so the check leaves it out.
function readBranchCommits(options: Readonly<CommitsCheckOptions>): Commit[] {
  const commits = readRangeCommits(options, options.ranges);

  // git log reads HEAD when stdin names no commit.
  if (commits.length === 0) {
    return [];
  }

  const result = options.runProgram(
    ['git', 'log', '--no-merges', '-z', '--format=%h%n%B', '--no-walk=unsorted', '--stdin'],
    { cwd: options.cwd, env: options.env, stdin: formatCommitLines(commits) },
  );

  if (result.exitCode !== 0) {
    throw new Error(`git log failed: ${result.stderr.trim()}`);
  }

  return result.stdout
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => {
      const newline = entry.indexOf('\n');

      return { hash: entry.slice(0, newline), message: entry.slice(newline + 1) };
    });
}

// Returns the exit code: 0 when clean or skipped, 1 with a problem, and 2 when the check cannot run.
export async function runCommitsCommand(args: readonly string[]): Promise<number> {
  const cwd = process.cwd();

  try {
    const lookup = await readCommitlint(cwd, process.env);

    if (lookup.kind === 'missing') {
      writeSkipNotice(lookup.reason);

      return 0;
    }

    const ranges = readPushedRanges({
      cwd,
      env: process.env,
      pushedRefs: await readPushedRefsInput(args, () => Bun.stdin.text()),
      runProgram,
    });

    const problems = runCommitsCheck({
      cwd,
      ranges,
      env: process.env,
      commitlint: lookup.commitlint,
      config: lookup.config,
      runProgram,
    });

    for (const problem of problems) {
      process.stdout.write(`${problem}\n`);
    }

    return problems.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`commits: ${error instanceof Error ? error.message : String(error)}\n`);

    return 2;
  }
}

function writeSkipNotice(reason: string): void {
  // GitHub Actions shows a line that starts with ::notice:: on the run's summary.
  const prefix = process.env['GITHUB_ACTIONS'] === 'true' ? '::notice::' : '';

  process.stdout.write(`${prefix}commits: skipped, because ${reason}\n`);
}

if (import.meta.main) {
  process.exitCode = await runCommitsCommand(process.argv.slice(2));
}
