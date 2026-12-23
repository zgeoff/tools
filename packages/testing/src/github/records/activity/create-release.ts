import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toOptionalTimestamp } from '../../state/to-optional-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { ReleaseRecord, ReleaseSeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';
import { createUser } from '../create-user.ts';

export function createRelease(state: FakeState, input: ReleaseSeed): ReleaseRecord {
  const repo = state.repos.get(input.repo);

  if (repo === undefined) {
    throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
  }

  const id = createID(state, 'release', input.id);
  const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));
  const draft = input.draft ?? false;

  const value: ReleaseRecord = {
    name: input.tag,
    body: null,
    prerelease: false,
    targetCommitish: repo.defaultBranch,
    ...input,
    id,
    draft,
    author: createUser(state, input.author ?? repo.fullName.split('/')[0] ?? '').login,
    createdAt,
    publishedAt: pickPublishedAt(input, createdAt),
    updatedAt: toTimestamp(input.updatedAt ?? createdAt),
  };

  return addRecord(state.releases, id, value, 'release');
}

// A draft is not published.
function pickPublishedAt(input: ReleaseSeed, createdAt: string): string | null {
  if (input.publishedAt !== undefined) {
    return toOptionalTimestamp(input.publishedAt) ?? null;
  }

  return input.draft === true ? null : createdAt;
}
