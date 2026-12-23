import { z } from 'zod';
import { collectRepoObjects } from '../git/collect-repo-objects.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { folderMode, submoduleMode } from '../git/constants.ts';
import { resolveRef } from '../git/resolve-ref.ts';
import { writeUpload } from '../git/write-upload.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { renderTree } from '../render/render-tree.ts';
import type { TreeEntry } from '../state/types.ts';
import { writeRequestedTree } from './write-requested-tree.ts';

const modes = ['100644', '100755', '040000', '160000', '120000'] as const;
const types = ['blob', 'tree', 'commit'] as const;

const changeSchema = z.object({
  path: z.string(),
  mode: z.enum(modes),
  type: z.enum(types).optional(),
  sha: z.string().nullable().optional(),
  content: z.string().optional(),
});

export type TreeChange = z.infer<typeof changeSchema>;

const bodySchema = z.object({ base_tree: z.string().optional(), tree: z.array(changeSchema) });

export function answerTree(call: RepoCall): Response {
  const ref = call.params['sha'] ?? '';
  const commit = resolveRef(call.state, call.repo.fullName, ref)?.sha ?? '';
  const sha = call.state.commits.get(call.repo.fullName)?.get(commit)?.tree ?? ref;

  if (!call.state.trees.has(sha) || !collectRepoObjects(call.state, call.repo.fullName).has(sha)) {
    return answerNotFound();
  }

  return answerJSON(renderTree(call, sha, call.url.searchParams.has('recursive')));
}

const workflowFolder = '.github/workflows/';

export function answerNewTree(call: RepoCall): Response {
  const body = parseBody(bodySchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const base = body.data.base_tree;
  const tree = body.data.tree;

  if (!canWriteWorkflows(call) && tree.some((change) => isWorkflowPath(change.path))) {
    return answerError(403, 'Resource not accessible by integration');
  }

  const held = collectRepoObjects(call.state, call.repo.fullName);

  if (base !== undefined && !(call.state.trees.has(base) && held.has(base))) {
    return answerError(422, 'base_tree is not a tree');
  }

  if (tree.some((change) => change.sha !== undefined && change.content !== undefined)) {
    return answerError(422, 'tree.sha and tree.content cannot both be given');
  }

  if (tree.some((change) => change.sha === undefined && change.content === undefined)) {
    return answerError(422, 'Must supply either tree.sha or tree.content');
  }

  const isMissing = tree.some(
    (change) =>
      typeof change.sha === 'string' &&
      change.mode !== submoduleMode &&
      !(
        (change.mode === folderMode ? call.state.trees : call.state.blobs).has(change.sha) &&
        held.has(change.sha)
      ),
  );

  if (isMissing) {
    return answerError(422, 'tree.sha does not exist');
  }

  const files =
    base === undefined ? new Map<string, TreeEntry>() : collectTreeFiles(call.state, base, true);

  const written = writeRequestedTree(call.state, files, tree);

  if (written === null) {
    return answerError(422, 'GitRPC::BadObjectState');
  }

  writeUpload(call.state, call.repo.fullName, written);

  return answerJSON(renderTree(call, written, false), 201);
}

// A path in the workflows folder, or a folder that holds it and so replaces it whole.
function isWorkflowPath(path: string): boolean {
  return path.startsWith(workflowFolder) || workflowFolder.startsWith(`${path}/`);
}

// An app writes a workflow file only with the workflows permission. The fake holds no scopes for a
// user's token, so a user who can write the contents can write a workflow too.
function canWriteWorkflows(call: RepoCall): boolean {
  return call.caller.kind !== 'installation' || call.caller.permissions['workflows'] === 'write';
}
