import { buildKey } from '../state/build-key.ts';
import { isSameName } from '../state/is-same-name.ts';
import type { FakeState } from '../state/types.ts';

export interface ResolvedRef {
  // The repo of the fork network that holds the commit.
  readonly repo: string;
  readonly sha: string;
}

// A branch name, a ref, a sha or a unique prefix of one, or owner:branch for a fork.
export function resolveRef(state: FakeState, repo: string, ref: string): ResolvedRef | undefined {
  const colon = ref.indexOf(':');

  if (colon !== -1) {
    const fork = findFork(state, repo, ref.slice(0, colon));

    return fork === undefined ? undefined : resolveRef(state, fork, ref.slice(colon + 1));
  }

  const name = ref.replace(/^(?:refs\/)?heads\//u, '');
  const branch = state.branches.get(buildKey(repo, name));
  const commits = state.commits.get(repo);

  if (branch !== undefined) {
    return { repo, sha: branch.sha };
  }

  if (commits?.has(ref) === true) {
    return { repo, sha: ref };
  }

  const matches = /^[\da-f]{4,39}$/u.test(ref)
    ? [...(commits?.keys() ?? [])].filter((sha) => sha.startsWith(ref))
    : [];

  const [match] = matches;

  return matches.length === 1 && match !== undefined ? { repo, sha: match } : undefined;
}

// The repo itself, its parent or one of its forks, by its owner.
function findFork(state: FakeState, repo: string, owner: string): string | undefined {
  const root = state.repos.get(repo)?.parent ?? repo;

  const family = [...state.repos.values()].filter(
    (candidate) => candidate.fullName === root || candidate.parent === root,
  );

  return family.find((candidate) => isSameName(candidate.fullName.split('/')[0] ?? '', owner))
    ?.fullName;
}
