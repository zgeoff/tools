import { toNodeID } from '../render/to-node-id.ts';
import { buildKey } from '../state/build-key.ts';
import { findRepo } from '../state/find-repo.ts';
import type { RepoRecord } from '../types.ts';
import { GraphQLRefusalError } from './graphql-refusal-error.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { renderGraphQLPull } from './render-graphql-pull.ts';
import type { GraphQLCall, PullPayload, ReleasePayload, RepositoryPayload } from './types.ts';

export interface RepositoryArgs {
  readonly owner: string;
  readonly name: string;
}

export function resolveRepository(call: GraphQLCall, args: RepositoryArgs): RepositoryPayload {
  const name = `${args.owner}/${args.name}`;
  const repo = findRepo(call.state, name);

  if (repo === undefined) {
    throw new GraphQLRefusalError({
      type: 'NOT_FOUND',
      message: `Could not resolve to a Repository with the name '${name}'.`,
    });
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'metadata', level: 'read' });

  if (refusal !== null) {
    throw new GraphQLRefusalError(refusal);
  }

  return {
    id: toNodeID('Repository', repo.id),
    name: repo.fullName.slice(repo.fullName.indexOf('/') + 1),
    nameWithOwner: repo.fullName,
    pullRequest: (pull) => resolvePull(call, repo, pull.number),
    release: (release) => resolveRelease(call, repo, release.tagName),
  };
}

function resolvePull(call: GraphQLCall, repo: RepoRecord, number: number): PullPayload {
  const refusal = pickGraphQLRefusal(call, repo, { name: 'pull_requests', level: 'read' });
  const pull = call.state.pulls.get(buildKey(repo.fullName, number));

  if (refusal !== null) {
    throw new GraphQLRefusalError(refusal);
  }

  if (pull === undefined) {
    throw new GraphQLRefusalError({
      type: 'NOT_FOUND',
      message: `Could not resolve to a PullRequest with the number of ${number}.`,
    });
  }

  return renderGraphQLPull(call.state, pull);
}

// null for a tag with no release, as GitHub answers, and for a draft.
function resolveRelease(
  call: GraphQLCall,
  repo: RepoRecord,
  tagName: string,
): ReleasePayload | null {
  const refusal = pickGraphQLRefusal(call, repo, { name: 'contents', level: 'read' });

  if (refusal !== null) {
    throw new GraphQLRefusalError(refusal);
  }

  const release = [...call.state.releases.values()].find(
    (candidate) =>
      candidate.repo === repo.fullName && candidate.tag === tagName && !candidate.draft,
  );

  return release === undefined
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
}
