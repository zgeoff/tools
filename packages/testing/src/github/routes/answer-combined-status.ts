import type { components } from '@octokit/openapi-types';
import { resolveRef } from '../git/resolve-ref.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { pickPage } from '../http/answer-page.ts';
import type { RepoCall } from '../http/types.ts';
import { renderRepo } from '../render/render-repo.ts';
import { toNodeID } from '../render/to-node-id.ts';
import { collectOldestFirst } from '../state/collect-oldest-first.ts';
import type { StatusRecord } from '../types.ts';

export function answerCombinedStatus(call: RepoCall): Response {
  const ref = call.params['ref'] ?? '';
  const sha = resolveRef(call.state, call.repo.fullName, ref)?.sha;

  if (sha === undefined) {
    return answerNotFound();
  }

  // The newest status of each context.
  const latest = [
    ...new Map(
      collectOldestFirst(call.state.statuses.values(), (status) => status.createdAt)
        .filter((status) => status.repo === call.repo.fullName && status.sha === sha)
        .map((status) => [status.context.toLowerCase(), status]),
    ).values(),
  ];

  const page = pickPage(call, latest);
  const repoURL = `${call.apiBase}/repos/${call.repo.fullName}`;

  const answer: components['schemas']['combined-commit-status'] = {
    state: pickCombinedState(latest),
    statuses: page.items.map((status) => ({
      description: status.description,
      id: status.id,
      node_id: toNodeID('StatusContext', status.id),
      state: status.state,
      context: status.context,
      target_url: status.targetURL,
      avatar_url: null,
      url: `${repoURL}/statuses/${sha}`,
      created_at: status.createdAt,
      updated_at: status.updatedAt,
    })),
    sha,
    total_count: latest.length,
    repository: { ...renderRepo(call, call.repo), license: null },
    commit_url: `${repoURL}/commits/${sha}`,
    url: `${repoURL}/commits/${sha}/status`,
  };

  return answerJSON(answer, 200, page.headers);
}

function pickCombinedState(statuses: readonly StatusRecord[]): 'failure' | 'pending' | 'success' {
  if (statuses.some((status) => status.state === 'failure' || status.state === 'error')) {
    return 'failure';
  }

  const isPending = statuses.length === 0 || statuses.some((status) => status.state === 'pending');

  return isPending ? 'pending' : 'success';
}
