import { appendFile, readFile } from 'node:fs/promises';
import type { CheckResults, GitleaksFinding } from '../checks/types.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { probeMovedHead } from './probe-moved-head.ts';
import { readResultsFile } from './read-results-file.ts';

export interface FindingsPost {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly readText: (path: string) => Promise<string>;

  readonly appendText: (path: string, text: string) => Promise<void>;

  readonly writeOutput: (text: string) => void;
}

// Comments each gitleaks finding once, or on a fork lists them in the job summary. It writes
// nothing when the pull request's head has moved past the run's commit, and it checks that again
// before each comment, since the list of comments and each post take time.
export async function postFindings(post: Readonly<FindingsPost>): Promise<number> {
  const results = await readResultsFile(post.env['RESULTS_FILE'] ?? '', post.readText);

  if (results === undefined || results.gitleaksCount === 0) {
    return 0;
  }

  const isMoved = await probeMovedHead(post);

  if (isMoved) {
    post.writeOutput(
      'The pull request head moved past this run, so the findings are not posted.\n',
    );

    return 0;
  }

  if (post.env['FORK'] === 'true') {
    const summaryPath = post.env['GITHUB_STEP_SUMMARY'] ?? '';

    if (summaryPath !== '') {
      await post.appendText(summaryPath, formatSummary(results));
    }

    return 0;
  }

  const repo = post.env['REPO'] ?? '';
  const prNumber = post.env['PR_NUMBER'] ?? '';
  const options = { cwd: post.cwd, env: post.env };

  // One JSON string per line, so a comment with newlines stays one entry.
  const listed = await runCheckedCommand(
    post.runCommand,
    [
      'gh',
      'api',
      '--paginate',
      `repos/${repo}/issues/${prNumber}/comments`,
      '--jq',
      '.[].body | @json',
    ],
    options,
  );

  const bodies = collectCommentBodies(listed.stdout);

  const posted = new Set<string>();

  for (const finding of results.gitleaks) {
    const marker = formatMarker(finding);

    if (posted.has(marker) || bodies.some((body) => body.includes(marker))) {
      continue;
    }

    posted.add(marker);

    const isMovedSinceList = await probeMovedHead(post);

    if (isMovedSinceList) {
      post.writeOutput(
        'The pull request head moved past this run, so the remaining findings are not posted.\n',
      );

      return 0;
    }

    await runCheckedCommand(
      post.runCommand,
      [
        'gh',
        'api',
        `repos/${repo}/issues/${prNumber}/comments`,
        '-f',
        `body=${formatComment(finding, marker)}`,
      ],
      options,
    );
  }

  if (results.gitleaksCount > results.gitleaks.length) {
    post.writeOutput(
      `::warning::gitleaks found ${results.gitleaksCount} possible secrets, and the results hold ${results.gitleaks.length} of them. Read the rest in the Scan for secrets step.\n`,
    );
  }

  return 0;
}

function formatSummary(results: Readonly<CheckResults>): string {
  const lines = results.gitleaks.map(
    (finding) =>
      `- rule ${escapeHTML(finding.ruleId)}: <code>${escapeHTML(finding.file)}</code> line ${finding.startLine}, commit <code>${finding.commit}</code>`,
  );

  const omitted = results.gitleaksCount - results.gitleaks.length;
  const more = omitted > 0 ? `\n${omitted} more are in the Scan for secrets step.\n` : '';

  return `## gitleaks found possible secrets\n\n${lines.join('\n')}\n${more}`;
}

function escapeHTML(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('`', '&#96;')
    .replaceAll('|', '&#124;');
}

function collectCommentBodies(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => line !== '')
    .flatMap((line) => {
      try {
        const body: unknown = JSON.parse(line);

        return typeof body === 'string' ? [body] : [];
      } catch {
        return [];
      }
    });
}

// The marker sits in an HTML comment, so a file name is percent-encoded and never holds `-->`.
export function formatMarker(finding: Readonly<GitleaksFinding>): string {
  const key = [
    finding.ruleId,
    encodeURIComponent(finding.file),
    finding.startLine,
    finding.commit,
  ].join(':');

  return `<!-- gitleaks:${key} -->`;
}

function formatComment(finding: Readonly<GitleaksFinding>, marker: string): string {
  return [
    marker,
    `gitleaks found a possible secret (rule ${escapeHTML(finding.ruleId)}) in <code>${escapeHTML(finding.file)}</code> at line ${finding.startLine}, in commit <code>${finding.commit}</code>.`,
    '',
    'Revoke the secret, then remove it from the pull request.',
  ].join('\n');
}

if (import.meta.main) {
  process.exitCode = await postFindings({
    cwd: process.cwd(),
    env: process.env,
    runCommand,
    readText: (path) => readFile(path, 'utf8'),
    appendText: (path, text) => appendFile(path, text),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
