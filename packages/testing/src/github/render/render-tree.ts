import type { components } from '@octokit/openapi-types';
import { folderMode, submoduleMode } from '../git/constants.ts';
import type { RepoCall } from '../http/types.ts';
import type { FakeState } from '../state/types.ts';

export function renderTree(
  call: RepoCall,
  sha: string,
  isRecursive: boolean,
): components['schemas']['git-tree'] {
  const gitURL = `${call.apiBase}/repos/${call.repo.fullName}/git`;
  const items = collectItems(call.state, sha, { gitURL, isRecursive, prefix: '' });
  const max = call.state.settings.maxTreeEntries;

  return {
    sha,
    url: `${gitURL}/trees/${sha}`,
    truncated: items.length > max,
    tree: items.slice(0, max),
  };
}

interface Listing {
  readonly gitURL: string;
  readonly isRecursive: boolean;
  readonly prefix: string;
}

type Item = components['schemas']['git-tree']['tree'][number];

function collectItems(state: FakeState, tree: string, listing: Listing): Item[] {
  const entries = [...(state.trees.get(tree) ?? [])].toSorted(([left], [right]) =>
    left < right ? -1 : 1,
  );

  const items: Item[] = [];

  for (const [name, entry] of entries) {
    const path = `${listing.prefix}${name}`;
    const type = pickType(entry.mode);
    const url = `${listing.gitURL}/${type}s/${entry.sha}`;
    const item: Item = { path, mode: entry.mode, type, sha: entry.sha, url };

    if (type === 'blob') {
      item.size = state.blobs.get(entry.sha)?.length ?? 0;
    }

    items.push(item);

    if (type === 'tree' && listing.isRecursive) {
      items.push(...collectItems(state, entry.sha, toFolderListing(listing, path)));
    }
  }

  return items;
}

function pickType(mode: string): 'blob' | 'tree' | 'commit' {
  if (mode === folderMode) {
    return 'tree';
  }

  return mode === submoduleMode ? 'commit' : 'blob';
}

function toFolderListing(listing: Listing, path: string): Listing {
  return { gitURL: listing.gitURL, isRecursive: listing.isRecursive, prefix: `${path}/` };
}
