import { z } from 'zod';
import { collectRange } from '../git/collect-range.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { collectPullCommits } from '../pulls/collect-pull-commits.ts';
import { createPull } from '../pulls/create-pull.ts';
import { renderPull } from '../render/render-pull.ts';
import { buildKey } from '../state/build-key.ts';
import { isSameName } from '../state/is-same-name.ts';
import { createCallerUser } from './create-caller-user.ts';

const createSchema = z.object({
  title: z.string(),
  head: z.string(),
  base: z.string(),
  body: markdownSchema.nullable().optional(),
  draft: z.boolean().optional(),
  maintainer_can_modify: z.boolean().optional(),
  head_repo: z.string().optional(),
});

export function answerNewPull(call: RepoCall): Response {
  const body = parseBody(createSchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const title = body.data.title;
  const head = body.data.head;
  const base = body.data.base;
  const draft = body.data.draft ?? false;
  const colon = head.indexOf(':');
  const ref = head.slice(colon + 1);
  const owner = colon === -1 ? call.repo.fullName.split('/')[0] : head.slice(0, colon);
  const headRepo = findHeadRepo(call, owner ?? '', body.data.head_repo);
  const headBranch = call.state.branches.get(buildKey(headRepo ?? '', ref));
  const baseBranch = call.state.branches.get(buildKey(call.repo.fullName, base));

  if (headRepo === undefined || headBranch === undefined) {
    return answerError(422, 'Validation Failed: head');
  }

  if (baseBranch === undefined) {
    return answerError(422, 'Validation Failed: base');
  }

  const isOpen = [...call.state.pulls.values()].some(
    (pull) =>
      pull.state === 'open' &&
      pull.repo === call.repo.fullName &&
      pull.headRepo === headRepo &&
      pull.head === ref &&
      pull.base === base,
  );

  if (isOpen) {
    return answerError(422, `A pull request already exists for ${owner}:${ref}.`);
  }

  const commits = collectPullCommits(call.state, { repo: call.repo.fullName, headRepo });

  if (collectRange(commits, baseBranch.sha, headBranch.sha).ahead.length === 0) {
    return answerError(422, `No commits between ${base} and ${head}`);
  }

  const pull = createPull(call.state, {
    repo: call.repo.fullName,
    head: ref,
    headRepo,
    base,
    title,
    body: body.data.body ?? null,
    draft,
    maintainerCanModify: body.data.maintainer_can_modify ?? false,
    user: createCallerUser(call),
  });

  return answerJSON(renderPull(call, pull), 201);
}

// The base repo or a fork of it, by its owner, and by head_repo when one owner holds several. The
// request gives head_repo as a name or as owner/name.
function findHeadRepo(
  call: RepoCall,
  owner: string,
  wanted: string | undefined,
): string | undefined {
  return [...call.state.repos.values()].find((repo) => {
    const [repoOwner = '', name = ''] = repo.fullName.split('/');

    return (
      (repo.fullName === call.repo.fullName || repo.parent === call.repo.fullName) &&
      isSameName(repoOwner, owner) &&
      (wanted === undefined || isSameName(wanted, name) || isSameName(wanted, repo.fullName))
    );
  })?.fullName;
}
