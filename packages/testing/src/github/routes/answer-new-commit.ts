import { z } from 'zod';
import { collectRepoObjects } from '../git/collect-repo-objects.ts';
import { writeCommit } from '../git/write-commit.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { renderGitCommit } from '../render/render-git-commit.ts';
import type { GitIdentity } from '../types.ts';
import { createCallerUser } from './create-caller-user.ts';

const identitySchema = z.object({
  name: z.string(),
  email: z.string(),
  date: z.iso.datetime({ offset: true }).optional(),
});

const bodySchema = z.object({
  message: z.string(),
  tree: z.string(),
  parents: z.array(z.string()).optional(),
  author: identitySchema.optional(),
  committer: identitySchema.optional(),
});

export function answerNewCommit(call: RepoCall): Response {
  const body = parseBody(bodySchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const tree = body.data.tree;
  const parents = body.data.parents ?? [];
  const author = body.data.author;
  const committer = body.data.committer;
  const commits = call.state.commits.get(call.repo.fullName);

  if (
    !call.state.trees.has(tree) ||
    !collectRepoObjects(call.state, call.repo.fullName).has(tree)
  ) {
    return answerError(422, 'Tree SHA does not exist');
  }

  if (parents.some((parent) => commits?.has(parent) !== true)) {
    return answerError(422, 'Parent SHA does not exist or is not a commit object');
  }

  const isAsCaller = author === undefined && committer === undefined;

  const commit = writeCommit(call.state, call.repo.fullName, {
    message: body.data.message,
    tree,
    parents,
    author: toIdentity(author),
    committer: toIdentity(committer),
    authorLogin: isAsCaller ? createCallerUser(call) : null,

    // GitHub signs a commit that an app makes as itself.
    verified: isAsCaller && call.caller.kind === 'installation',
  });

  return answerJSON(renderGitCommit(call, commit), 201);
}

function toIdentity(
  given: z.infer<typeof identitySchema> | undefined,
): Partial<GitIdentity> | undefined {
  const date = given?.date;

  return given && { name: given.name, email: given.email, ...(date !== undefined && { date }) };
}
