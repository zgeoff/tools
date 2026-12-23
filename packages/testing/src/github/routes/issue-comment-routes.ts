import { z } from 'zod';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { answerPage } from '../http/answer-page.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { createIssueComment } from '../records/issues/create-issue-comment.ts';
import { renderIssueComment } from '../render/render-issue-comment.ts';
import { findIssueView } from '../state/find-issue-view.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
import { issueCommentsRead, issueCommentsWrite } from './constants.ts';
import { createCallerUser } from './create-caller-user.ts';

const bodySchema = z.object({ body: markdownSchema });

export const issueCommentRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/issues/{number}/comments',
    auth: issueCommentsRead,
    answer: answerIssueComments,
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/issues/{number}/comments',
    auth: issueCommentsWrite,
    answer: answerNewIssueComment,
  },
  {
    method: 'PATCH',
    path: '/repos/{owner}/{repo}/issues/comments/{id}',
    auth: issueCommentsWrite,
    answer: answerEditedIssueComment,
  },
];

function answerIssueComments(call: RepoCall): Response {
  const number = Number(call.params['number']);
  const since = Date.parse(call.url.searchParams.get('since') ?? '1970-01-01T00:00:00Z');

  if (findIssueView(call.state, call.repo.fullName, number) === undefined) {
    return answerNotFound();
  }

  const comments = [...call.state.issueComments.values()].filter(
    (comment) =>
      comment.repo === call.repo.fullName &&
      comment.number === number &&
      Date.parse(comment.updatedAt) >= since,
  );

  return answerPage(call, comments, (comment) => renderIssueComment(call, comment));
}

function answerNewIssueComment(call: RepoCall): Response {
  const number = Number(call.params['number']);
  const body = parseBody(bodySchema, call.body);

  if (findIssueView(call.state, call.repo.fullName, number) === undefined) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const comment = createIssueComment(call.state, {
    repo: call.repo.fullName,
    number,
    body: body.data.body,
    author: createCallerUser(call),
  });

  return answerJSON(renderIssueComment(call, comment), 201);
}

function answerEditedIssueComment(call: RepoCall): Response {
  const comment = call.state.issueComments.get(Number(call.params['id']));
  const body = parseBody(bodySchema, call.body);

  if (comment === undefined || comment.repo !== call.repo.fullName) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const next = {
    ...comment,
    body: body.data.body,
    updatedAt: formatTimestamp(call.state.settings.now()),
  };

  call.state.issueComments.set(comment.id, next);

  return answerJSON(renderIssueComment(call, next));
}
