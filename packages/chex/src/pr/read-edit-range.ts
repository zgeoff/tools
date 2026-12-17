import { isRecord } from '@zgeoff/std';
import type { PrRange, PrRangeOptions } from './read-pr-range.ts';
import { runGit } from './run-git.ts';

// The range an existing PR holds: its remote base, or the --base the edit sets, to its head commit.
// Throws when gh or git cannot give a range.
export function readEditRange(options: Readonly<PrRangeOptions>): PrRange {
  const view = options.runProgram(
    [
      'gh',
      'pr',
      'view',
      ...(options.flags.target === undefined ? [] : [options.flags.target]),
      '--json',
      'baseRefName,headRefOid',
      ...(options.flags.repo === undefined ? [] : ['--repo', options.flags.repo]),
    ],
    { cwd: options.cwd, env: options.env },
  );

  if (view.exitCode !== 0) {
    throw new Error(`gh pr view failed: ${view.stderr.trim()}`);
  }

  const pr = parsePrView(view.stdout);
  const base = options.flags.base ?? pr.baseRefName;

  runGit(options, [
    'fetch',
    '--quiet',
    'origin',
    `+refs/heads/${base}:refs/remotes/origin/${base}`,
  ]);

  const hasHead = options.runProgram(['git', 'cat-file', '-e', `${pr.headRefOid}^{commit}`], {
    cwd: options.cwd,
    env: options.env,
  });

  if (hasHead.exitCode !== 0) {
    runGit(options, ['fetch', '--quiet', 'origin', pr.headRefOid]);
  }

  return { base: `origin/${base}`, head: pr.headRefOid, notices: [] };
}

function parsePrView(text: string): { readonly baseRefName: string; readonly headRefOid: string } {
  const value: unknown = JSON.parse(text);

  if (
    !isRecord(value) ||
    typeof value['baseRefName'] !== 'string' ||
    typeof value['headRefOid'] !== 'string' ||
    value['baseRefName'] === '' ||
    value['headRefOid'] === ''
  ) {
    throw new Error('gh pr view gave no base branch and head commit');
  }

  return { baseRefName: value['baseRefName'], headRefOid: value['headRefOid'] };
}
