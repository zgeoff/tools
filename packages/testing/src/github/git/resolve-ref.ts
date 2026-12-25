import { buildKey } from '../state/build-key.ts';
import { isSameName } from '../state/is-same-name.ts';
import type { FakeState } from '../state/types.ts';

export interface ResolvedRef {
  // The repo of the fork network that holds the commit.
  readonly repo: string;
  readonly sha: string;
}

// A branch or tag name, a ref, a sha or a unique prefix of one, or owner:ref for a fork.
export function resolveRef(state: FakeState, repo: string, ref: string): ResolvedRef | undefined {
  const colon = ref.indexOf(':');

  if (colon !== -1) {
    const fork = findFork(state, repo, ref.slice(0, colon));

    return fork === undefined ? undefined : resolveRef(state, fork, ref.slice(colon + 1));
  }

  const named = findNamedSHA(state, repo, ref);
  const commits = state.commits.get(repo);

  if (named !== undefined) {
    return { repo, sha: named };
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

// The commit of the branch or tag that the ref names. A full ref means only what it says. A bare
// name that both have means the branch, as GitHub reads it for a commit, a comparison and contents.
function findNamedSHA(state: FakeState, repo: string, ref: string): string | undefined {
  const pickBranchSHA = (name: string) => state.branches.get(buildKey(repo, name))?.sha;
  const pickTagSHA = (name: string) => state.tags.get(buildKey(repo, name))?.sha;
  const groups = /^(?<full>refs\/)?(?<kind>heads|tags)\/(?<name>.+)$/u.exec(ref)?.groups;
  const name = groups?.['name'] ?? '';
  const short = groups?.['kind'] === 'tags' ? pickTagSHA : pickBranchSHA;

  if (groups?.['full'] !== undefined) {
    return short(name);
  }

  return (groups === undefined ? undefined : short(name)) ?? pickBranchSHA(ref) ?? pickTagSHA(ref);
}
