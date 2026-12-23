import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import type { RepoCall } from '../http/types.ts';
import { renderGitCommit } from '../render/render-git-commit.ts';

export function answerGitCommit(call: RepoCall): Response {
  const commit = call.state.commits.get(call.repo.fullName)?.get(call.params['sha'] ?? '');

  return commit === undefined ? answerNotFound() : answerJSON(renderGitCommit(call, commit));
}
