import { z } from 'zod';
import { collectAncestors } from '../git/collect-ancestors.ts';
import { hasClashingBranch } from '../git/has-clashing-branch.ts';
import { isRefName } from '../git/is-ref-name.ts';
import { pickDeleteRefusal } from '../git/pick-delete-refusal.ts';
import { removeBranch } from '../git/remove-branch.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { answerPage } from '../http/answer-page.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { renderRef } from '../render/render-ref.ts';
import { buildKey } from '../state/build-key.ts';
import { pickEmptyRefusal } from './pick-empty-refusal.ts';

const createSchema = z.object({ ref: z.string(), sha: z.string() });
const updateSchema = z.object({ sha: z.string(), force: z.boolean().optional() });
const contentsRead = { name: 'contents', level: 'read' } as const;
const contentsWrite = { name: 'contents', level: 'write' } as const;
const branchPrefix = 'refs/heads/';

export const refRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/git/ref/heads/{branch+}',
    auth: contentsRead,
    answer: (call) => {
      const branch = readBranch(call);

      return (
        pickEmptyRefusal(call) ??
        (branch === undefined ? answerNotFound() : answerJSON(renderRef(call, branch)))
      );
    },
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/git/matching-refs/heads/{prefix*}',
    auth: contentsRead,
    answer: (call) => {
      const branches = [...call.state.branches.values()]
        .filter(
          (branch) =>
            branch.repo === call.repo.fullName &&
            branch.name.startsWith(call.params['prefix'] ?? ''),
        )
        .toSorted((left, right) => (left.name < right.name ? -1 : 1));

      return (
        pickEmptyRefusal(call) ?? answerPage(call, branches, (branch) => renderRef(call, branch))
      );
    },
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/git/refs',
    auth: contentsWrite,
    answer: answerNewRef,
  },
  {
    method: 'PATCH',
    path: '/repos/{owner}/{repo}/git/refs/heads/{branch+}',
    auth: contentsWrite,
    answer: answerMovedRef,
  },
  {
    method: 'DELETE',
    path: '/repos/{owner}/{repo}/git/refs/heads/{branch+}',
    auth: contentsWrite,
    answer: answerRemovedRef,
  },
];

function readBranch(call: RepoCall) {
  return call.state.branches.get(buildKey(call.repo.fullName, call.params['branch'] ?? ''));
}

function answerNewRef(call: RepoCall): Response {
  const empty = pickEmptyRefusal(call);
  const body = parseBody(createSchema, call.body);

  if (empty !== null) {
    return empty;
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const ref = body.data.ref;
  const sha = body.data.sha;
  const name = ref.slice(branchPrefix.length);

  if (!ref.startsWith(branchPrefix) || name === '') {
    return answerError(422, `Reference name must start with ${branchPrefix}`);
  }

  if (!isRefName(name)) {
    return answerError(422, `${ref} is not a valid ref name.`);
  }

  if (call.state.branches.has(buildKey(call.repo.fullName, name))) {
    return answerError(422, 'Reference already exists');
  }

  if (call.state.commits.get(call.repo.fullName)?.has(sha) !== true) {
    return answerError(422, 'Object does not exist');
  }

  if (hasClashingBranch(call.state, { repo: call.repo.fullName, name })) {
    return answerError(422, 'Reference update failed');
  }

  const branch = { repo: call.repo.fullName, name, sha, requiredChecks: [] };

  call.state.branches.set(buildKey(call.repo.fullName, name), branch);

  return answerJSON(renderRef(call, branch), 201);
}

function answerMovedRef(call: RepoCall): Response {
  const empty = pickEmptyRefusal(call);
  const body = parseBody(updateSchema, call.body);

  if (empty !== null) {
    return empty;
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const branch = readBranch(call);
  const commits = call.state.commits.get(call.repo.fullName);
  const sha = body.data.sha;
  const force = body.data.force;

  if (branch === undefined) {
    return answerError(422, 'Reference does not exist');
  }

  if (commits?.has(sha) !== true) {
    return answerError(422, 'Object does not exist');
  }

  if (force !== true && !collectAncestors(commits, sha).has(branch.sha)) {
    return answerError(422, 'Update is not a fast forward');
  }

  const next = { ...branch, sha };

  call.state.branches.set(buildKey(branch.repo, branch.name), next);

  return answerJSON(renderRef(call, next));
}

function answerRemovedRef(call: RepoCall): Response {
  const empty = pickEmptyRefusal(call);
  const name = call.params['branch'] ?? '';
  const refusal = pickDeleteRefusal(call.state, call.repo, name);

  if (empty !== null) {
    return empty;
  }

  if (refusal !== null) {
    return answerError(422, refusal);
  }

  removeBranch(call.state, { repo: call.repo.fullName, name });

  return new Response(null, { status: 204 });
}
