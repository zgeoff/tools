import type { MergedReleasePR } from './types.ts';

export function pickNewestReleasePR(prs: readonly MergedReleasePR[]): MergedReleasePR | null {
  return prs.reduce<MergedReleasePR | null>(
    (newest, pr) => (newest === null || pr.mergedAt > newest.mergedAt ? pr : newest),
    null,
  );
}
