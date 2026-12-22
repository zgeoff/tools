import type { Caller } from '../http/types.ts';
import type { FakeState } from '../state/types.ts';

export interface GraphQLCall {
  readonly state: FakeState;
  readonly caller: Caller;
}

export interface Refusal {
  readonly type: 'NOT_FOUND' | 'FORBIDDEN' | 'UNPROCESSABLE';
  readonly message: string;
}

// The objects of the schema. A member that is a function answers a field, so a field runs only when
// a request selects it.
export interface PageArgs {
  readonly first?: number | null;
  readonly after?: string | null;
}

export interface PageInfoPayload {
  readonly hasNextPage: boolean;
  readonly endCursor: string | null;
}

export interface CommentPayload {
  readonly id: string;
  readonly databaseId: number;

  // A BigInt, which GraphQL writes as a string.
  readonly fullDatabaseId: string;
  readonly body: string;
  readonly path: string;
  readonly createdAt: string;
  readonly author: {
    readonly __typename: 'Bot' | 'Organization' | 'User';
    readonly login: string;
  };
}

export interface CommentConnectionPayload {
  readonly totalCount: number;
  readonly nodes: readonly CommentPayload[];
  readonly pageInfo: PageInfoPayload;
}

export interface ThreadPayload {
  readonly id: string;
  readonly isResolved: boolean;
  readonly isOutdated: boolean;
  readonly path: string;
  readonly line: number | null;
  readonly comments: (args: PageArgs) => CommentConnectionPayload;
}

export interface ThreadConnectionPayload {
  readonly totalCount: number;
  readonly nodes: readonly ThreadPayload[];
  readonly pageInfo: PageInfoPayload;
}

export interface PullPayload {
  readonly id: string;
  readonly number: number;
  readonly autoMergeRequest: { readonly mergeMethod: 'MERGE' | 'SQUASH' | 'REBASE' } | null;
  readonly reviewThreads: (args: PageArgs) => ThreadConnectionPayload;
}

export interface ReleasePayload {
  readonly id: string;
  readonly databaseId: number;
  readonly tagName: string;
  readonly name: string | null;
  readonly isDraft: boolean;
  readonly isPrerelease: boolean;
  readonly publishedAt: string | null;
}

export interface PullArgs {
  readonly number: number;
}

export interface ReleaseArgs {
  readonly tagName: string;
}

export interface RepositoryPayload {
  readonly id: string;
  readonly name: string;
  readonly nameWithOwner: string;
  readonly pullRequest: (args: PullArgs) => PullPayload;
  readonly release: (args: ReleaseArgs) => ReleasePayload | null;
}
