import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { answerPage } from '../http/answer-page.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { collectPullChanges } from '../pulls/collect-pull-changes.ts';
import { readPull } from '../pulls/read-pull.ts';
import { renderCommit } from '../render/render-commit.ts';
import { renderDiffEntry } from '../render/render-diff-entry.ts';
import { renderPull, renderPullSummary } from '../render/render-pull.ts';
import { isSameName } from '../state/is-same-name.ts';
import type { PullRecord } from '../types.ts';
import { answerEditedPull } from './answer-edited-pull.ts';
import { answerMerge } from './answer-merge.ts';
import { answerNewPull } from './answer-new-pull.ts';
import { readRoutePull } from './read-route-pull.ts';

const pullsRead = { name: 'pull_requests', level: 'read' } as const;
const pullsWrite = { name: 'pull_requests', level: 'write' } as const;

// GitHub lists no more of a pull request's files and commits than this.
const maxPullFiles = 3000;
const maxPullCommits = 250;

export const pullRoutes: readonly Route[] = [
  { method: 'GET', path: '/repos/{owner}/{repo}/pulls', auth: pullsRead, answer: answerPulls },
  { method: 'POST', path: '/repos/{owner}/{repo}/pulls', auth: pullsWrite, answer: answerNewPull },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/pulls/{number}',
    auth: pullsRead,
    answer: (call) => {
      const pull = readRoutePull(call);

      return pull === undefined ? answerNotFound() : answerJSON(renderPull(call, pull));
    },
  },
  {
    method: 'PATCH',
    path: '/repos/{owner}/{repo}/pulls/{number}',
    auth: pullsWrite,
    answer: answerEditedPull,
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/pulls/{number}/files',
    auth: pullsRead,
    answer: (call) =>
      answerFromPull(call, (pull) => {
        const files = collectPullChanges(call.state, pull).files;

        return answerPage(call, files.slice(0, maxPullFiles), (file) =>
          renderDiffEntry(call, file, pull.headSHA),
        );
      }),
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/pulls/{number}/commits',
    auth: pullsRead,
    answer: (call) =>
      answerFromPull(call, (pull) => {
        const commits = collectPullChanges(call.state, pull).commits;

        return answerPage(call, commits.slice(0, maxPullCommits), (commit) =>
          renderCommit(call, commit),
        );
      }),
  },
  {
    method: 'PUT',
    path: '/repos/{owner}/{repo}/pulls/{number}/merge',
    auth: { name: 'contents', level: 'write' },
    answer: answerMerge,
  },
];

function answerPulls(call: RepoCall): Response {
  const query = call.url.searchParams;
  const state = query.get('state') ?? 'open';
  const head = query.get('head');
  const base = query.get('base');
  const [headOwner, ...headRef] = (head ?? '').split(':');

  const matching = [...call.state.pulls.values()].filter(
    (pull) =>
      pull.repo === call.repo.fullName &&
      (state === 'all' || pull.state === state) &&
      (base === null || pull.base === base) &&
      (head === null ||
        (pull.head === headRef.join(':') &&
          isSameName(pull.headRepo.split('/')[0] ?? '', headOwner ?? ''))),
  );

  const sort = query.get('sort') ?? 'created';
  const direction = query.get('direction') ?? (sort === 'created' ? 'desc' : 'asc');

  // The fake stores each timestamp in one fixed form, so the strings sort by time.
  const ascending = matching.toSorted(
    (left, right) =>
      (sort === 'updated' ? left.updatedAt.localeCompare(right.updatedAt) : 0) ||
      left.number - right.number,
  );

  const sorted = direction === 'asc' ? ascending : ascending.toReversed();

  return answerPage(call, sorted, (stored) =>
    renderPullSummary(call, readPull(call.state, stored)),
  );
}

function answerFromPull(call: RepoCall, answer: (pull: PullRecord) => Response): Response {
  const pull = readRoutePull(call);

  return pull === undefined ? answerError(404, 'Not Found') : answer(pull);
}
