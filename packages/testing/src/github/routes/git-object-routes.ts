import type { components } from '@octokit/openapi-types';
import { z } from 'zod';
import { collectRepoObjects } from '../git/collect-repo-objects.ts';
import { writeBlob } from '../git/write-blob.ts';
import { writeUpload } from '../git/write-upload.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { answerBlobBytes } from '../render/answer-blob-bytes.ts';
import { formatBase64 } from '../render/format-base64.ts';
import { toNodeID } from '../render/to-node-id.ts';
import { answerGitCommit } from './answer-git-commit.ts';
import { answerNewCommit } from './answer-new-commit.ts';
import { answerNewTree, answerTree } from './answer-tree.ts';
import { pickEmptyRefusal } from './pick-empty-refusal.ts';

const contentsRead = { name: 'contents', level: 'read' } as const;
const contentsWrite = { name: 'contents', level: 'write' } as const;

export const gitObjectRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/git/commits/{sha}',
    auth: contentsRead,
    answer: (call) => pickEmptyRefusal(call) ?? answerGitCommit(call),
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/git/commits',
    auth: contentsWrite,
    answer: (call) => pickEmptyRefusal(call) ?? answerNewCommit(call),
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/git/trees/{sha+}',
    auth: contentsRead,
    answer: (call) => pickEmptyRefusal(call) ?? answerTree(call),
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/git/trees',
    auth: contentsWrite,
    answer: (call) => pickEmptyRefusal(call) ?? answerNewTree(call),
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/git/blobs/{sha}',
    auth: contentsRead,
    answer: (call) => pickEmptyRefusal(call) ?? answerBlob(call),
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/git/blobs',
    auth: contentsWrite,
    answer: (call) => pickEmptyRefusal(call) ?? answerNewBlob(call),
  },
];

function answerBlob(call: RepoCall): Response {
  const sha = call.params['sha'] ?? '';
  const bytes = call.state.blobs.get(sha);

  if (bytes === undefined || !collectRepoObjects(call.state, call.repo.fullName).has(sha)) {
    return answerNotFound();
  }

  if (call.headers.get('accept')?.includes('raw') === true) {
    return answerBlobBytes(bytes);
  }

  const answer: components['schemas']['blob'] = {
    sha,
    node_id: toNodeID('Blob', sha),
    size: bytes.length,
    url: `${call.apiBase}/repos/${call.repo.fullName}/git/blobs/${sha}`,
    content: formatBase64(bytes),
    encoding: 'base64',
  };

  return answerJSON(answer);
}

const blobSchema = z.object({
  content: z.string(),

  // GitHub's own spelling of the encoding, which clients send.
  // oxlint-disable-next-line unicorn/text-encoding-identifier-case
  encoding: z.enum(['utf-8', 'base64']).optional(),
});

function answerNewBlob(call: RepoCall): Response {
  const body = parseBody(blobSchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const content = body.data.content;
  const encoding = body.data.encoding;

  if (encoding === 'base64' && !/^[\d+/=A-Za-z\s]*$/u.test(content)) {
    return answerError(422, 'content is not valid Base64');
  }

  const bytes = encoding === 'base64' ? new Uint8Array(Buffer.from(content, 'base64')) : content;
  const sha = writeBlob(call.state, bytes);

  writeUpload(call.state, call.repo.fullName, sha);

  const answer: components['schemas']['short-blob'] = {
    sha,
    url: `${call.apiBase}/repos/${call.repo.fullName}/git/blobs/${sha}`,
  };

  return answerJSON(answer, 201);
}
