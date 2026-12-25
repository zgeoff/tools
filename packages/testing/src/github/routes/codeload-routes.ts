import { buildArchive } from '../archive/build-archive.ts';
import { resolveRef } from '../git/resolve-ref.ts';
import type { RepoCall, Route } from '../http/types.ts';

const contentsRead = { name: 'contents', level: 'read' } as const;

// Source archive downloads, on their own host.
export const codeloadRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/{owner}/{repo}/legacy.tar.gz/{ref+}',
    auth: contentsRead,
    takesArchiveToken: true,
    answer: answerArchive,
  },
];

function answerArchive(call: RepoCall): Response {
  const sha = resolveRef(call.state, call.repo.fullName, call.params['ref'] ?? '')?.sha ?? '';
  const commit = call.state.commits.get(call.repo.fullName)?.get(sha);

  if (commit === undefined) {
    return new Response('404: Not Found', { status: 404 });
  }

  const folder = `${call.repo.fullName.replace('/', '-')}-${commit.sha.slice(0, 7)}`;

  return new Response(Buffer.from(buildArchive(call.state, commit, folder)), {
    headers: {
      'content-type': 'application/x-gzip',
      'content-disposition': `attachment; filename=${folder}.tar.gz`,
    },
  });
}
