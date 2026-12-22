import { toNodeID } from '../render/to-node-id.ts';
import { buildKey } from '../state/build-key.ts';
import { findRepo } from '../state/find-repo.ts';
import type { RepoRecord } from '../types.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { renderThreadConnection } from './render-thread-connection.ts';
import type { Field, GraphQLCall, Resolved } from './types.ts';

interface RepositoryPayload {
  readonly id: string;
  readonly name: string;
  readonly nameWithOwner: string;
}

export function resolveRepository(call: GraphQLCall, field: Field): Resolved {
  const name = `${String(field.args['owner'])}/${String(field.args['name'])}`;
  const repo = findRepo(call.state, name);

  const unknown = {
    isValid: false,
    error: {
      type: 'NOT_FOUND',
      message: `Could not resolve to a Repository with the name '${name}'.`,
    },
  } as const;

  if (repo === undefined) {
    return unknown;
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'metadata', level: 'read' });

  if (refusal !== null) {
    return { isValid: false, error: refusal };
  }

  const own: RepositoryPayload = {
    id: toNodeID('Repository', repo.id),
    name: repo.fullName.slice(repo.fullName.indexOf('/') + 1),
    nameWithOwner: repo.fullName,
  };

  // The nested objects go under the keys the request names them by.
  const value: Record<string, unknown> = { ...own };

  for (const inner of field.fields) {
    const resolved = resolveRepositoryField(call, repo, inner);

    if (!resolved.isValid) {
      return resolved;
    }

    if (resolved.value !== undefined) {
      value[inner.key] = resolved.value;
    }
  }

  return { isValid: true, value };
}

// undefined for a field the repository answers from its own values.
function resolveRepositoryField(call: GraphQLCall, repo: RepoRecord, field: Field): Resolved {
  if (field.name === 'pullRequest') {
    return resolvePull(call, repo, field);
  }

  if (field.name === 'release') {
    return resolveRelease(call, repo, field);
  }

  return { isValid: true, value: undefined };
}

interface PullPayload {
  readonly id: string;
  readonly number: number;
}

function resolvePull(call: GraphQLCall, repo: RepoRecord, field: Field): Resolved {
  const refusal = pickGraphQLRefusal(call, repo, { name: 'pull_requests', level: 'read' });
  const number = Number(field.args['number']);
  const pull = call.state.pulls.get(buildKey(repo.fullName, number));

  if (refusal !== null) {
    return { isValid: false, error: refusal };
  }

  if (pull === undefined) {
    return {
      isValid: false,
      error: {
        type: 'NOT_FOUND',
        message: `Could not resolve to a PullRequest with the number of ${number}.`,
      },
    };
  }

  const own: PullPayload = { id: toNodeID('PullRequest', pull.id), number: pull.number };
  const value: Record<string, unknown> = { ...own };

  for (const inner of field.fields.filter((each) => each.name === 'reviewThreads')) {
    value[inner.key] = renderThreadConnection(call.state, pull, inner);
  }

  return { isValid: true, value };
}

interface ReleasePayload {
  readonly id: string;
  readonly databaseId: number;
  readonly tagName: string;
  readonly name: string | null;
  readonly isDraft: boolean;
  readonly isPrerelease: boolean;
  readonly publishedAt: string | null;
}

// null for a tag with no release, as GitHub answers, and for a draft.
function resolveRelease(call: GraphQLCall, repo: RepoRecord, field: Field): Resolved {
  const refusal = pickGraphQLRefusal(call, repo, { name: 'contents', level: 'read' });

  if (refusal !== null) {
    return { isValid: false, error: refusal };
  }

  const release = [...call.state.releases.values()].find(
    (candidate) =>
      candidate.repo === repo.fullName &&
      candidate.tag === field.args['tagName'] &&
      !candidate.draft,
  );

  const value: ReleasePayload | null =
    release === undefined
      ? null
      : {
          id: toNodeID('Release', release.id),
          databaseId: release.id,
          tagName: release.tag,
          name: release.name,
          isDraft: release.draft,
          isPrerelease: release.prerelease,
          publishedAt: release.publishedAt,
        };

  return { isValid: true, value };
}
