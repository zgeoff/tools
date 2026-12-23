import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import { countComments } from '../state/count-comments.ts';
import type { IssueView } from '../state/find-issue-view.ts';
import { renderLabel } from './render-label.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

export function renderIssue(call: RepoCall, issue: IssueView): components['schemas']['issue'] {
  const repoURL = `${call.apiBase}/repos/${issue.repo}`;
  const url = `${repoURL}/issues/${issue.number}`;
  const kind = issue.pull === null ? 'issues' : 'pull';
  const html = `${call.htmlBase}/${issue.repo}/${kind}/${issue.number}`;
  const pullURL = `${repoURL}/pulls/${issue.number}`;
  const nodeType = issue.pull === null ? 'Issue' : 'PullRequest';

  return {
    url,
    repository_url: repoURL,
    labels_url: `${url}/labels{/name}`,
    comments_url: `${url}/comments`,
    events_url: `${url}/events`,
    html_url: html,
    id: issue.id,
    node_id: toNodeID(nodeType, issue.id),
    number: issue.number,
    title: issue.title,
    user: renderUser(call, issue.user),
    labels: issue.labels.map((name) => renderLabel(call, issue.repo, name)),
    state: issue.state,
    locked: false,
    assignee: null,
    assignees: [],
    milestone: null,
    comments: countComments(call.state.issueComments, issue),
    created_at: issue.createdAt,
    updated_at: issue.updatedAt,
    closed_at: issue.closedAt,
    author_association: 'CONTRIBUTOR',
    body: issue.body,
    ...(issue.pull !== null && {
      pull_request: {
        url: pullURL,
        html_url: html,
        diff_url: `${html}.diff`,
        patch_url: `${html}.patch`,
        merged_at: issue.pull.mergedAt,
      },
    }),
  };
}
