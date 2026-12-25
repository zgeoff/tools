import { isClashingBranchName } from '../git/is-clashing-branch-name.ts';
import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { FakeGitHubRecords, TagRecord, TagSeed } from '../types.ts';
import { addRecord } from './add-record.ts';
import { createRecords } from './create-records.ts';

export function createTagRecords(state: FakeState): FakeGitHubRecords['tags'] {
  return createRecords({
    label: 'tag',
    readAll: () => [...state.tags.values()],
    read: (key) => state.tags.get(buildKey(key.repo, key.name)),
    add: (input) => createTag(state, input),
    change: (current, changes) => {
      const next = { ...current, ...changes, repo: current.repo, name: current.name };

      state.tags.set(buildKey(current.repo, current.name), next);

      return next;
    },
  });
}

function createTag(state: FakeState, input: TagSeed): TagRecord {
  const repo = state.repos.get(input.repo);

  if (repo === undefined) {
    throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
  }

  // git cannot hold two tags when one name is a folder of the other.
  const isClashing = [...state.tags.values()].some(
    (other) => other.repo === repo.fullName && isClashingBranchName(input.name, other.name),
  );

  if (isClashing) {
    throw new Error(`${repo.fullName} has a tag that the name ${input.name} clashes with`);
  }

  const sha = input.sha ?? state.branches.get(buildKey(repo.fullName, repo.defaultBranch))?.sha;

  if (sha === undefined) {
    throw new Error(`${repo.fullName} is empty, so a new tag needs a sha`);
  }

  const value = { ...input, sha };

  return addRecord(state.tags, buildKey(repo.fullName, input.name), value, 'tag');
}
