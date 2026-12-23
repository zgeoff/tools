import type { components } from '@octokit/openapi-types';
import { symlinkMode } from '../git/constants.ts';
import { getTreeSHA } from '../git/get-tree-sha.ts';
import type { RepoCall } from '../http/types.ts';
import type { TreeEntry } from '../state/types.ts';
import { encodePath } from './encode-path.ts';
import { formatBase64 } from './format-base64.ts';

type FileContent = components['schemas']['content-file'];

type LinkContent = components['schemas']['content-symlink'];

type FolderItem = components['schemas']['content-directory'][number];

// GitHub's limits: a bigger file comes with no content, and a folder lists no more entries.
const maxContentBytes = 1_000_000;
const maxFolderEntries = 1000;

export interface ContentFile {
  readonly path: string;
  readonly ref: string;
  readonly entry: TreeEntry;
}

export function renderContent(call: RepoCall, file: ContentFile): FileContent | LinkContent {
  const path = file.path;
  const ref = file.ref;
  const entry = file.entry;
  const bytes = call.state.blobs.get(entry.sha) ?? new Uint8Array();

  const shared = {
    ...buildContentLinks(call, { ref, path, sha: entry.sha, kind: 'blob' }),
    sha: entry.sha,
    path,
  };

  const name = path.slice(path.lastIndexOf('/') + 1);

  if (entry.mode === symlinkMode) {
    const target = new TextDecoder().decode(bytes);

    return { ...shared, type: 'symlink', target, size: bytes.length, name };
  }

  const isTooBig = bytes.length > maxContentBytes;

  return {
    ...shared,
    type: 'file',
    encoding: isTooBig ? 'none' : 'base64',
    content: isTooBig ? '' : formatBase64(bytes),
    size: bytes.length,
    name,
  };
}

export interface ContentFolder {
  readonly path: string;
  readonly ref: string;
  readonly files: ReadonlyMap<string, TreeEntry>;

  // The sha of the commit's tree.
  readonly tree: string;
}

// The entries of the folder, by name. Empty when there is no such folder.
export function renderFolder(call: RepoCall, folder: ContentFolder): FolderItem[] {
  const prefix = folder.path === '' ? '' : `${folder.path}/`;

  const names = new Map<string, TreeEntry | null>();

  for (const [path, entry] of folder.files) {
    if (path.startsWith(prefix)) {
      const [name = '', ...rest] = path.slice(prefix.length).split('/');
      const value = rest.length === 0 ? entry : null;

      names.set(name, value);
    }
  }

  const sorted = [...names].toSorted(([left], [right]) => (left < right ? -1 : 1));

  return sorted.slice(0, maxFolderEntries).map(([name, entry]) => {
    const path = `${prefix}${name}`;
    const sha = entry?.sha ?? getTreeSHA(call.state, folder.tree, path);
    const kind = entry === null ? 'tree' : 'blob';
    const links = buildContentLinks(call, { ref: folder.ref, path, sha, kind });
    const size = call.state.blobs.get(sha)?.length ?? 0;
    const item = Object.assign(links, { size, name, path, sha });

    if (entry === null) {
      return Object.assign(item, { type: 'dir' as const, download_url: null });
    }

    const type = entry.mode === symlinkMode ? ('symlink' as const) : ('file' as const);

    return Object.assign(item, { type });
  });
}

// The folder as one object, which the object media type asks for.
export function renderFolderObject(
  call: RepoCall,
  folder: ContentFolder,
): components['schemas']['content-tree'] {
  const path = folder.path;
  const sha = getTreeSHA(call.state, folder.tree, path);

  return {
    ...buildContentLinks(call, { ref: folder.ref, path, sha, kind: 'tree' }),
    type: 'dir',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    sha,
    size: 0,
    download_url: null,
    entries: renderFolder(call, folder),
  };
}

interface LinkTarget {
  readonly ref: string;
  readonly path: string;
  readonly sha: string;
  readonly kind: 'blob' | 'tree';
}

function buildContentLinks(call: RepoCall, target: LinkTarget) {
  const ref = target.ref;
  const path = target.path;
  const sha = target.sha;
  const kind = target.kind;
  const repoURL = `${call.apiBase}/repos/${call.repo.fullName}`;
  const file = encodePath(path);
  const at = encodePath(ref);
  const url = `${repoURL}/contents/${file}?ref=${at}`;
  const gitURL = `${repoURL}/git/${kind}s/${sha}`;
  const html = `${call.htmlBase}/${call.repo.fullName}/${kind}/${at}/${file}`;

  return {
    url,
    git_url: gitURL,
    html_url: html,
    download_url: `${call.rawBase}/${call.repo.fullName}/${at}/${file}`,
    _links: { self: url, git: gitURL, html },
  };
}
