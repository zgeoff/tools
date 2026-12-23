import type { components } from '@octokit/openapi-types';
import type { FileChange } from '../git/collect-file-changes.ts';
import type { RepoCall } from '../http/types.ts';
import { encodePath } from './encode-path.ts';

export function renderDiffEntry(
  call: RepoCall,
  change: FileChange,
  ref: string,
): components['schemas']['diff-entry'] {
  const path = encodePath(change.path);
  const additions = change.additions;
  const deletions = change.deletions;
  const patch = change.patch;
  const html = `${call.htmlBase}/${call.repo.fullName}`;

  return {
    sha: change.sha,
    filename: change.path,
    status: change.status,
    additions,
    deletions,
    changes: additions + deletions,
    blob_url: `${html}/blob/${ref}/${path}`,
    raw_url: `${html}/raw/${ref}/${path}`,
    contents_url: `${call.apiBase}/repos/${call.repo.fullName}/contents/${path}?ref=${encodePath(ref)}`,
    ...(patch !== null && { patch }),
    ...(change.previousPath !== undefined && { previous_filename: change.previousPath }),
  };
}
