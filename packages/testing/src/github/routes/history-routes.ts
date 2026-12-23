import type { components } from '@octokit/openapi-types';
import { collectFileChanges } from '../git/collect-file-changes.ts';
import { collectRange } from '../git/collect-range.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { resolveRef } from '../git/resolve-ref.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { pickPage } from '../http/answer-page.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { encodePath } from '../render/encode-path.ts';
import { renderCommit } from '../render/render-commit.ts';
import { renderDiffEntry } from '../render/render-diff-entry.ts';
import type { StoredCommit } from '../state/types.ts';
import { answerCheckRuns } from './answer-check-runs.ts';
import { answerCombinedStatus } from './answer-combined-status.ts';

const contentsRead = { name: 'contents', level: 'read' } as const;

// GitHub's limits for a compare or a commit with no page asked.
const maxComparedCommits = 250;
const maxListedFiles = 300;

// GitHub pages through no more of a commit's files than this.
const maxCommitFiles = 3000;

export const historyRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/compare/{spec+}',
    auth: contentsRead,
    answer: answerComparison,
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/commits/{ref+}/check-runs',
    auth: { name: 'checks', level: 'read' },
    answer: answerCheckRuns,
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/commits/{ref+}/status',
    auth: { name: 'statuses', level: 'read' },
    answer: answerCombinedStatus,
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/commits/{ref+}',
    auth: contentsRead,
    answer: answerCommit,
  },
];

function answerComparison(call: RepoCall): Response {
  const [baseRef = '', headRef = ''] = (call.params['spec'] ?? '').split('...');
  const base = resolveRef(call.state, call.repo.fullName, baseRef);
  const head = resolveRef(call.state, call.repo.fullName, headRef);

  if (base === undefined || head === undefined) {
    return answerNotFound();
  }

  const commits = new Map<string, StoredCommit>([
    ...(call.state.commits.get(base.repo) ?? []),
    ...(call.state.commits.get(head.repo) ?? []),
  ]);

  const baseCommit = commits.get(base.sha);
  const range = collectRange(commits, base.sha, head.sha);
  const mergeBase = commits.get(range.mergeBase ?? '');

  if (baseCommit === undefined || mergeBase === undefined) {
    return answerNotFound();
  }

  const page = isPaged(call)
    ? pickPage(call, range.ahead)
    : { items: range.ahead.slice(-maxComparedCommits), headers: {} };

  // Only the first page lists the files.
  const isFirstPage = Number(call.url.searchParams.get('page') ?? '1') <= 1;

  const files = collectFileChanges(
    call.state,
    collectTreeFiles(call.state, mergeBase.tree),
    collectTreeFiles(call.state, commits.get(head.sha)?.tree ?? ''),
  ).slice(0, maxListedFiles);

  const spec = `${encodePath(baseRef)}...${encodePath(headRef)}`;
  const html = `${call.htmlBase}/${call.repo.fullName}/compare/${spec}`;
  const url = `${call.apiBase}/repos/${call.repo.fullName}/compare/${spec}`;

  const answer: components['schemas']['commit-comparison'] = {
    url,
    html_url: html,
    permalink_url: html,
    diff_url: `${html}.diff`,
    patch_url: `${html}.patch`,
    base_commit: renderCommit(call, baseCommit),
    merge_base_commit: renderCommit(call, mergeBase),
    status: pickComparisonStatus(range.ahead.length, range.behindBy),
    ahead_by: range.ahead.length,
    behind_by: range.behindBy,
    total_commits: range.ahead.length,
    commits: page.items.map((commit) => renderCommit(call, commit)),
    ...(isFirstPage && { files: files.map((file) => renderDiffEntry(call, file, head.sha)) }),
  };

  return answerJSON(answer, 200, page.headers);
}

function isPaged(call: RepoCall): boolean {
  return call.url.searchParams.has('page') || call.url.searchParams.has('per_page');
}

function pickComparisonStatus(
  ahead: number,
  behind: number,
): 'diverged' | 'ahead' | 'behind' | 'identical' {
  if (ahead > 0 && behind > 0) {
    return 'diverged';
  }

  if (ahead > 0) {
    return 'ahead';
  }

  return behind > 0 ? 'behind' : 'identical';
}

function answerCommit(call: RepoCall): Response {
  const ref = call.params['ref'] ?? '';
  const sha = resolveRef(call.state, call.repo.fullName, ref)?.sha ?? '';
  const commits = call.state.commits.get(call.repo.fullName);
  const commit = commits?.get(sha);

  if (commit === undefined) {
    return answerError(422, `No commit found for SHA: ${ref}`);
  }

  const parent = commits?.get(commit.parents[0] ?? '');

  const files = collectFileChanges(
    call.state,
    collectTreeFiles(call.state, parent?.tree ?? ''),
    collectTreeFiles(call.state, commit.tree),
  );

  const additions = files.reduce((sum, file) => sum + file.additions, 0);
  const deletions = files.reduce((sum, file) => sum + file.deletions, 0);

  // The files come 300 to a page unless the request names a size.
  const page = pickPage(call, files.slice(0, maxCommitFiles), maxListedFiles);

  const answer: components['schemas']['commit'] = {
    ...renderCommit(call, commit),
    stats: { additions, deletions, total: additions + deletions },
    files: page.items.map((file) => renderDiffEntry(call, file, commit.sha)),
  };

  return answerJSON(answer, 200, page.headers);
}
