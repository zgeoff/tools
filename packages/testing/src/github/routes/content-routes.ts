import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { resolveRef } from '../git/resolve-ref.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { answerBlobBytes } from '../render/answer-blob-bytes.ts';
import { renderContent, renderFolder, renderFolderObject } from '../render/render-content.ts';
import { findLinkTarget } from './find-link-target.ts';

export const contentRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/contents/{path*}',
    auth: { name: 'contents', level: 'read' },
    answer: answerContent,
  },
];

function answerContent(call: RepoCall): Response {
  const path = (call.params['path'] ?? '').replace(/\/$/u, '');
  const ref = call.url.searchParams.get('ref') ?? call.repo.defaultBranch;
  const commits = call.state.commits.get(call.repo.fullName);

  if ((commits?.size ?? 0) === 0) {
    return answerError(404, 'This repository is empty.');
  }

  const commit = commits?.get(resolveRef(call.state, call.repo.fullName, ref)?.sha ?? '');

  if (commit === undefined) {
    return answerError(404, `No commit found for the ref ${ref}`);
  }

  const files = collectTreeFiles(call.state, commit.tree);
  const file = files.get(path);

  if (file !== undefined) {
    // A link to a file of the repo answers with that file.
    const entry = findLinkTarget(call.state, files, path) ?? file;
    const bytes = call.state.blobs.get(entry.sha) ?? new Uint8Array();

    return call.headers.get('accept')?.includes('raw') === true
      ? answerBlobBytes(bytes)
      : answerJSON(renderContent(call, { path, ref, entry }));
  }

  const folder = { path, ref, files, tree: commit.tree };
  const listing = renderFolder(call, folder);

  if (listing.length === 0) {
    return answerNotFound();
  }

  // Matches application/vnd.github.object and its +json form.
  if (call.headers.get('accept')?.includes('vnd.github.object') !== true) {
    return answerJSON(listing);
  }

  return answerJSON(renderFolderObject(call, folder));
}
