import { resolveRef } from '../git/resolve-ref.ts';
import { answerError } from '../http/answer-error.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { encodePath } from '../render/encode-path.ts';
import { buildKey } from '../state/build-key.ts';
import { createID } from '../state/create-id.ts';

const contentsRead = { name: 'contents', level: 'read' } as const;

export const archiveRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/tarball/{ref*}',
    auth: contentsRead,
    answer: answerArchiveLink,
  },
];

// Redirects to the archive of the ref, or of the default branch.
function answerArchiveLink(call: RepoCall): Response {
  const asked = call.params['ref'] ?? '';
  const ref = asked === '' ? `refs/heads/${call.repo.defaultBranch}` : asked;
  const key = buildKey(call.repo.fullName, ref);
  const isBare = !/^refs\/(?:heads|tags)\//u.test(ref);

  if (isBare && call.state.branches.has(key) && call.state.tags.has(key)) {
    return answerAmbiguousRef(call, ref);
  }

  if (resolveRef(call.state, call.repo.fullName, ref) === undefined) {
    return answerNotFound();
  }

  const url = `${call.codeloadBase}/${call.repo.fullName}/legacy.tar.gz/${encodePath(ref)}`;

  // A client drops its authorization on the way to another host, so the URL of a private repo's
  // archive carries its own.
  const query = call.repo.private ? `?token=${createArchiveToken(call)}` : '';

  return new Response(null, { status: 302, headers: { location: `${url}${query}` } });
}

// GitHub picks neither when a branch and a tag share the name that an archive is asked by.
function answerAmbiguousRef(call: RepoCall, ref: string): Response {
  const base = `${call.htmlBase}/${call.repo.fullName}/tarball/refs`;
  const branch = `${base}/heads/${encodePath(ref)}`;
  const tag = `${base}/tags/${encodePath(ref)}`;

  return answerError(300, `'${ref}' has multiple possibilities: ${branch}, ${tag}`, {
    link: `<${branch}>; rel="alternate", <${tag}>; rel="alternate"`,
  });
}

// GitHub's lifetime for the link to a private repo's archive.
const archiveLinkLifetimeMs = 5 * 60 * 1000;

function createArchiveToken(call: RepoCall): string {
  // A reset starts the count again, so the token names the reset too, and no link outlives one.
  const token = `archive-${call.state.resets}-${createID(call.state, 'archive token')}`;

  call.state.archiveTokens.set(token, {
    repo: call.repo.fullName,
    expiresAtMs: call.state.settings.now() + archiveLinkLifetimeMs,
  });

  return token;
}
