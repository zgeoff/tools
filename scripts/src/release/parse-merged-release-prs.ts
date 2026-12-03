import { findField } from './find-field.ts';
import type { MergedReleasePR } from './types.ts';

// Reads the JSON that `gh pr list --json number,mergeCommit,mergedAt` prints, and skips a PR with
// no merge commit.
export function parseMergedReleasePRs(text: string): MergedReleasePR[] {
  const list: unknown = JSON.parse(text);

  if (!Array.isArray(list)) {
    return [];
  }

  const items: unknown[] = list;

  return items.flatMap((item) => {
    const number = findField(item, 'number');
    const mergeCommit = findField(findField(item, 'mergeCommit'), 'oid');
    const mergedAt = findField(item, 'mergedAt');

    return typeof number === 'number' &&
      typeof mergeCommit === 'string' &&
      typeof mergedAt === 'string'
      ? [{ number, mergeCommit, mergedAt }]
      : [];
  });
}
