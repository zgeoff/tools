import { answerError } from '../http/answer-error.ts';
import type { RepoCall } from '../http/types.ts';
import { hasBranch } from './has-branch.ts';

// git routes answer 409 for an empty repo, which to GitHub is one with no branch.
export function pickEmptyRefusal(call: RepoCall): Response | null {
  return hasBranch(call.state, call.repo.fullName)
    ? null
    : answerError(409, 'Git Repository is empty.');
}
