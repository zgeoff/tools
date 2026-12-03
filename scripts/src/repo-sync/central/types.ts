export interface RegistryRepo {
  // True hands the repo to the central run; false leaves it on the dispatch and its stub.
  readonly central: boolean;
  readonly include: readonly string[];
  readonly skip: readonly string[];
}

// Keyed by the repo's owner/name.
export type SyncRegistry = ReadonlyMap<string, RegistryRepo>;

export type RepoSync =
  | { readonly repo: string; readonly outcome: 'current' }
  | { readonly repo: string; readonly outcome: 'pending'; readonly pr: number }
  | { readonly repo: string; readonly outcome: 'held'; readonly pr: number }
  | {
      readonly repo: string;
      readonly outcome: 'updated';
      readonly pr: number;
      readonly entries: readonly string[];
    }
  | { readonly repo: string; readonly outcome: 'closed'; readonly pr: number }
  | {
      readonly repo: string;
      readonly outcome: 'skipped';
      readonly reason: 'not-central' | 'not-in-subset';
    }
  | { readonly repo: string; readonly outcome: 'failed'; readonly reason: string };

// One file of a repo's tree: a blob's mode and ID, as git records them.
export interface TreeFile {
  readonly sha: string;
  readonly mode: string;
}

// The blobs of a tree by path. A symlink has mode 120000.
export type TreeFiles = ReadonlyMap<string, TreeFile>;

export type FileChange =
  | {
      readonly kind: 'write';
      readonly path: string;
      readonly mode: string;
      readonly content: Uint8Array;
    }
  | { readonly kind: 'remove'; readonly path: string };

// What one commit of the sync branch does.
export interface EntryChange {
  readonly name: string;
  readonly description: string;
  readonly subject: string;
  readonly files: readonly FileChange[];
}

export interface AppCredentials {
  readonly clientID: string;
  readonly privateKey: string;
}

export interface TokenMinter {
  readonly fetch: typeof fetch;
  readonly credentials: AppCredentials;
  readonly readNowSeconds: () => number;
}

export type TokenPermissions = Readonly<Record<string, 'read' | 'write'>>;

export interface InstallationTokenRequest {
  // The owner and name of the repo the token is for.
  readonly repo: string;
  readonly permissions: TokenPermissions;
}

export interface InstallationToken {
  readonly token: string;
  readonly expiresAt: string;
}

export interface SyncPullRequestText {
  readonly title: string;
  readonly body: string;
}

export interface OpenedPullRequest {
  readonly number: number;
  readonly id: string;
}

export interface PullRequestState {
  readonly number: number;
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly hasAutoMerge: boolean;
}

export interface RepoState {
  // The node ID of the repo, which GraphQL names it by.
  readonly id: string;
  readonly base: string;
  readonly baseHead: string;
  readonly baseTree: string;
  readonly files: TreeFiles;
  readonly branchHead: string | null;

  // The open pull request of the sync branch that targets main, or null.
  readonly pullRequest: PullRequestState | null;
}

// What the run computed for the repo: the commits to write, and the entries the pull request names.
export interface RepoChanges {
  // One commit each, in the order they land on main: the entries, the old stub's removal, the
  // retired files, and the pins.
  readonly changes: readonly EntryChange[];
  readonly listed: readonly { readonly name: string; readonly description: string }[];
}

// Everything the run reads about a repo before it decides what to do.
export interface RepoFacts {
  readonly state: RepoState;

  // The commit of zgeoff/tools the run syncs.
  readonly syncSha: string;

  // True when a workflow of main pins a commit after the synced one.
  readonly hasNewerPinOnMain: boolean;

  // True when the App wrote every commit that the sync branch holds beyond main; a branch that is
  // absent, or sits on main, holds none.
  readonly isAppOnly: boolean;

  // The tree of the sync branch, read only for an open pull request of the App's own commits that
  // sits beyond main.
  readonly branchFiles: TreeFiles | null;

  // True when a workflow of the branch pins a commit after the synced one.
  readonly hasNewerPinOnBranch: boolean;

  // Where a file's first line must carry the text of a workflow that a sync delivers.
  readonly marker: string;

  // Every path the manifest of the synced commit delivers, at its real path in the repo's tree. A
  // file that main already holds in the manifest's form is absent from the changes, and a newer
  // commit can still update it.
  readonly deliveredPaths: readonly string[];

  // The text of each workflow file that the branch holds and main lacks, read only when the branch
  // pins a newer commit.
  readonly branchOnlyWorkflows: ReadonlyMap<string, string>;

  // Null until the run needs it to decide.
  readonly changes: RepoChanges | null;
}

export type RepoPlan =
  | { readonly kind: 'current' }

  // The run cannot decide without the changes.
  | { readonly kind: 'read-changes' }
  | { readonly kind: 'held'; readonly pr: number }
  | { readonly kind: 'fail'; readonly reason: string }

  // The open pull request pins a newer commit, so the run leaves it as it is.
  | { readonly kind: 'waiting'; readonly pr: number }
  | { readonly kind: 'close'; readonly pr: number; readonly branchHead: string }
  | {
      readonly kind: 'pending';
      readonly pullRequest: PullRequestState;
      readonly branchHead: string;
      readonly text: SyncPullRequestText;
      readonly shouldEnableAutoMerge: boolean;
    }
  | {
      readonly kind: 'write';
      readonly pullRequest: PullRequestState | null;
      readonly changes: readonly EntryChange[];
      readonly text: SyncPullRequestText;
      readonly shouldDisableAutoMerge: boolean;
    };

// What the run found on the sync branch when a write of it failed.
export interface BranchWriteFacts {
  // The head the run read, or null when the branch did not exist.
  readonly expectedHead: string | null;
  readonly currentHead: string | null;
  readonly pr: number | null;

  // True when the App wrote every commit of the branch beyond main.
  readonly isAppOnly: boolean;
}
