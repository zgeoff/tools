import { z } from 'zod';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { answerPage } from '../http/answer-page.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { createIssue } from '../records/issues/create-issue.ts';
import { renderIssue } from '../render/render-issue.ts';
import { countComments } from '../state/count-comments.ts';
import { findIssueView } from '../state/find-issue-view.ts';
import type { IssueView } from '../state/find-issue-view.ts';
import { createCallerUser } from './create-caller-user.ts';

const createSchema = z.object({
  title: z.string(),
  body: markdownSchema.nullable().optional(),
  labels: z.array(z.string()).optional(),
});

export const issueRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/issues',
    auth: { name: 'issues', level: 'read' },
    answer: answerIssues,
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/issues',
    auth: { name: 'issues', level: 'write' },
    answer: answerNewIssue,
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/issues/{number}',
    auth: { name: 'issues', level: 'read' },
    answer: answerIssue,
  },
];

// Issues and pull requests both, as GitHub lists them.
function answerIssues(call: RepoCall): Response {
  const query = call.url.searchParams;
  const state = query.get('state') ?? 'open';
  const labels = query.get('labels')?.split(',') ?? [];
  const since = Date.parse(query.get('since') ?? '1970-01-01T00:00:00Z');
  const sort = query.get('sort') ?? 'created';
  const direction = query.get('direction') ?? 'desc';

  const numbers = [...call.state.issues.values(), ...call.state.pulls.values()].flatMap((issue) =>
    issue.repo === call.repo.fullName ? [issue.number] : [],
  );

  const ascending = numbers
    .flatMap((number): IssueView[] => {
      const view = findIssueView(call.state, call.repo.fullName, number);

      return view === undefined ? [] : [view];
    })
    .filter(
      (issue) =>
        (state === 'all' || issue.state === state) &&
        labels.every((label) => issue.labels.includes(label)) &&
        Date.parse(issue.updatedAt) >= since,
    )

    .toSorted(
      (left, right) => compareIssues(call, sort, left, right) || left.number - right.number,
    );

  const sorted = direction === 'asc' ? ascending : ascending.toReversed();

  return answerPage(call, sorted, (issue) => renderIssue(call, issue));
}

// The fake stores each timestamp in one fixed form, so the strings sort by time.
function compareIssues(call: RepoCall, sort: string, left: IssueView, right: IssueView): number {
  if (sort === 'comments') {
    const comments = call.state.issueComments;

    return countComments(comments, left) - countComments(comments, right);
  }

  const field = sort === 'updated' ? 'updatedAt' : 'createdAt';

  return left[field].localeCompare(right[field]);
}

function answerNewIssue(call: RepoCall): Response {
  const body = parseBody(createSchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const issue = createIssue(call.state, {
    repo: call.repo.fullName,
    title: body.data.title,
    body: body.data.body ?? null,
    labels: body.data.labels ?? [],
    user: createCallerUser(call),
  });

  return answerJSON(renderIssue(call, { ...issue, pull: null }), 201);
}

function answerIssue(call: RepoCall): Response {
  const issue = findIssueView(call.state, call.repo.fullName, Number(call.params['number']));

  return issue === undefined ? answerNotFound() : answerJSON(renderIssue(call, issue));
}
