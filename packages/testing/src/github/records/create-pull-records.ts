import { createPull } from '../pulls/create-pull.ts';
import { readPull } from '../pulls/read-pull.ts';
import { writePull } from '../pulls/write-pull.ts';
import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { FakeGitHubRecords } from '../types.ts';
import { createRecords } from './create-records.ts';
import { writeBranchCommit } from './create-repo.ts';

export function createPullRecords(state: FakeState): FakeGitHubRecords['pulls'] {
  return createRecords({
    label: 'pull request',
    readAll: () => [...state.pulls.values()].map((pull) => readPull(state, pull)),
    read: (key) => {
      const stored = state.pulls.get(buildKey(key.repo, key.number));

      return stored === undefined ? undefined : readPull(state, stored);
    },
    add: (input) => createPull(state, input),
    change: (current, changes) => {
      const stored = state.pulls.get(buildKey(current.repo, current.number));
      const { files, headSHA, repo: _repo, number: _number, id: _id, ...fields } = changes;

      if (stored === undefined) {
        throw new Error(`no pull request ${current.number} in ${current.repo}`);
      }

      // GitHub leaves the head of a closed pull request where it was, whatever its branch gains.
      if (headSHA !== undefined && stored.state === 'closed') {
        throw new Error(`pull request ${current.number} is closed, so its headSHA can't change`);
      }

      if (files !== undefined || headSHA !== undefined) {
        writeBranchCommit(state, {
          repo: stored.headRepo,
          branch: stored.head,
          files: files ?? {},
          sha: headSHA,
          message: 'change',
        });
      }

      return writePull(state, stored, fields);
    },
  });
}
