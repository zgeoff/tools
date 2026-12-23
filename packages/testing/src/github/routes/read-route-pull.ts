import type { RepoCall } from '../http/types.ts';
import { readPull } from '../pulls/read-pull.ts';
import { buildKey } from '../state/build-key.ts';
import type { PullRecord } from '../types.ts';

// The pull request the path names.
export function readRoutePull(call: RepoCall): PullRecord | undefined {
  const stored = call.state.pulls.get(buildKey(call.repo.fullName, Number(call.params['number'])));

  return stored === undefined ? undefined : readPull(call.state, stored);
}
