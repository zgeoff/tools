import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { resolveRef } from '../git/resolve-ref.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { answerBlobBytes } from '../render/answer-blob-bytes.ts';

// Raw file downloads, on their own host.
export const rawRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/{owner}/{repo}/{rest+}',
    auth: { name: 'contents', level: 'read' },
    answer: answerRawFile,
  },
];

// The ref may hold slashes, so each split of the path is tried, the shortest ref first.
function answerRawFile(call: RepoCall): Response {
  const segments = (call.params['rest'] ?? '').split('/');

  for (let split = 1; split < segments.length; split++) {
    const ref = segments.slice(0, split).join('/');
    const sha = resolveRef(call.state, call.repo.fullName, ref)?.sha ?? '';
    const commit = call.state.commits.get(call.repo.fullName)?.get(sha);

    const entry =
      commit === undefined
        ? undefined
        : collectTreeFiles(call.state, commit.tree).get(segments.slice(split).join('/'));

    if (entry !== undefined) {
      return answerBlobBytes(call.state.blobs.get(entry.sha) ?? new Uint8Array());
    }
  }

  return new Response('404: Not Found', { status: 404 });
}
