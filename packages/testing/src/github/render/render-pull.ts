import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import { collectPullChanges } from '../pulls/collect-pull-changes.ts';
import type { PullRecord, RepoRecord } from '../types.ts';
import { renderRepo } from './render-repo.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

type SimplePull = components['schemas']['pull-request-simple'];

type FullPull = components['schemas']['pull-request'];

type Summary = SimplePull & Pick<FullPull, 'head' | 'base'>;

export function renderPullSummary(call: RepoCall, pull: PullRecord): Summary {
  const repoURL = `${call.apiBase}/repos/${pull.repo}`;
  const url = `${repoURL}/pulls/${pull.number}`;
  const html = `${call.htmlBase}/${pull.repo}/pull/${pull.number}`;
  const issueURL = `${repoURL}/issues/${pull.number}`;
  const commentsURL = `${issueURL}/comments`;
  const reviewCommentsURL = `${url}/comments`;
  const statusesURL = `${repoURL}/statuses/${pull.headSHA}`;

  return {
    url,
    id: pull.id,
    node_id: toNodeID('PullRequest', pull.id),
    html_url: html,
    diff_url: `${html}.diff`,
    patch_url: `${html}.patch`,
    issue_url: issueURL,
    commits_url: `${url}/commits`,
    review_comments_url: reviewCommentsURL,
    review_comment_url: `${repoURL}/pulls/comments{/number}`,
    comments_url: commentsURL,
    statuses_url: statusesURL,
    number: pull.number,
    state: pull.state,
    locked: false,
    title: pull.title,
    user: renderUser(call, pull.user),
    body: pull.body,
    labels: pull.labels.map((name) => renderLabel(call, pull.repo, name)),
    milestone: null,
    created_at: pull.createdAt,
    updated_at: pull.updatedAt,
    closed_at: pull.closedAt,
    merged_at: pull.mergedAt,
    merge_commit_sha: pull.mergeCommitSHA,
    assignee: null,
    assignees: [],
    requested_reviewers: [],
    requested_teams: [],
    head: renderSide(call, pull.headRepo, pull.head, pull.headSHA),
    base: renderSide(call, pull.repo, pull.base, pull.baseSHA),
    _links: {
      self: { href: url },
      html: { href: html },
      issue: { href: issueURL },
      comments: { href: commentsURL },
      review_comments: { href: reviewCommentsURL },
      review_comment: { href: `${repoURL}/pulls/comments{/number}` },
      commits: { href: `${url}/commits` },
      statuses: { href: statusesURL },
    },
    author_association: 'CONTRIBUTOR',
    auto_merge: renderAutoMerge(call, pull),
    draft: pull.draft,
  };
}

// The pull request as a read of one answers it, with what the list leaves out.
export function renderPull(call: RepoCall, pull: PullRecord): FullPull {
  const summary = renderPullSummary(call, pull);
  const changes = collectPullChanges(call.state, pull);

  return {
    ...summary,
    state: pull.state,
    user: renderUser(call, pull.user),
    merged: pull.merged,
    mergeable: pull.mergeable,
    mergeable_state: pickMergeableState(pull),
    merged_by: pull.mergedBy === null ? null : renderUser(call, pull.mergedBy),
    comments: 0,
    review_comments: 0,
    maintainer_can_modify: pull.maintainerCanModify,
    commits: changes.commits.length,
    additions: changes.files.reduce((sum, file) => sum + file.additions, 0),
    deletions: changes.files.reduce((sum, file) => sum + file.deletions, 0),
    changed_files: changes.files.length,
  };
}

function renderLabel(call: RepoCall, repo: string, name: string) {
  return {
    id: 0,
    node_id: toNodeID('Label', name),
    url: `${call.apiBase}/repos/${repo}/labels/${encodeURIComponent(name)}`,
    name,
    description: '',
    color: 'ededed',
    default: false,
  };
}

function renderSide(call: RepoCall, fullName: string, ref: string, sha: string) {
  const stored: RepoRecord | undefined = call.state.repos.get(fullName);
  const [owner = ''] = fullName.split('/');

  return {
    label: `${owner}:${ref}`,
    ref,
    sha,
    user: renderUser(call, owner),
    repo: renderRepo(call, stored ?? call.repo),
  };
}

function renderAutoMerge(call: RepoCall, pull: PullRecord) {
  return pull.autoMerge === null
    ? null
    : {
        enabled_by: renderUser(call, pull.autoMerge.enabledBy),
        merge_method: pull.autoMerge.mergeMethod,
        commit_title: pull.autoMerge.commitTitle,
        commit_message: pull.autoMerge.commitMessage,
      };
}

function pickMergeableState(pull: PullRecord): string {
  if (pull.draft) {
    return 'draft';
  }

  if (pull.mergeable === null) {
    return 'unknown';
  }

  return pull.mergeable ? 'clean' : 'dirty';
}
