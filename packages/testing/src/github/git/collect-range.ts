import type { StoredCommit } from '../state/types.ts';
import { collectAncestors } from './collect-ancestors.ts';

export interface CommitRange {
  // The nearest commit both sides reach, or null for unrelated histories.
  readonly mergeBase: string | null;

  // The commits that only the head reaches, parents before children.
  readonly ahead: readonly StoredCommit[];

  // How many commits only the base reaches.
  readonly behindBy: number;
}

export function collectRange(
  commits: ReadonlyMap<string, StoredCommit>,
  base: string,
  head: string,
): CommitRange {
  const fromBase = collectAncestors(commits, base);
  const fromHead = collectAncestors(commits, head);
  const common = [...fromHead].filter((sha) => fromBase.has(sha));

  // The best common ancestor is one that no other common ancestor reaches.
  const beaten = new Set(common.flatMap((sha) => commits.get(sha)?.parents ?? []));

  for (const sha of beaten) {
    for (const parent of commits.get(sha)?.parents ?? []) {
      beaten.add(parent);
    }
  }

  const mergeBase = common.find((sha) => !beaten.has(sha)) ?? null;
  const ahead: StoredCommit[] = [];

  const seen = new Set(fromBase);

  const stack = [{ sha: head, isExpanded: false }];

  while (stack.length > 0) {
    const item = stack.pop();
    const commit = item === undefined ? undefined : commits.get(item.sha);

    if (item === undefined || commit === undefined) {
      continue;
    }

    if (item.isExpanded) {
      ahead.push(commit);
    } else if (!seen.has(item.sha)) {
      seen.add(item.sha);
      stack.push({ sha: item.sha, isExpanded: true });

      for (const parent of commit.parents.toReversed()) {
        stack.push({ sha: parent, isExpanded: false });
      }
    }
  }

  return { mergeBase, ahead, behindBy: [...fromBase].filter((sha) => !fromHead.has(sha)).length };
}
