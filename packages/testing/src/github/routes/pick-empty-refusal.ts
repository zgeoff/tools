import { answerError } from '../http/answer-error.ts';
import type { RepoCall } from '../http/types.ts';

// git routes answer 409 for a repo with no commit.
export function pickEmptyRefusal(call: RepoCall): Response | null {
  return (call.state.commits.get(call.repo.fullName)?.size ?? 0) === 0
    ? answerError(409, 'Git Repository is empty.')
    : null;
}
