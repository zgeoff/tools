import type { TreeFiles } from '../../fs/types.ts';

export type * from './activity/types.ts';
export type * from './branch-rules/types.ts';
export type * from './issues/types.ts';
export type * from './reviews/types.ts';

export type FakePermissions = Readonly<Record<string, 'read' | 'write' | 'admin'>>;

export interface AppSeed {
  readonly id?: number;
  readonly clientID?: string;
  readonly slug?: string;
  readonly name?: string;

  // PEM, PKCS#1 or PKCS#8. A fixed PKCS#8 test key when unset.
  readonly privateKey?: string;
}

export type AppRecord = Readonly<Required<AppSeed>>;

export type UserType = 'User' | 'Bot' | 'Organization';

export interface UserSeed {
  readonly login: string;
  readonly id?: number;
  readonly type?: UserType;
}

export type UserRecord = Readonly<Required<UserSeed>>;

export interface InstallationSeed {
  readonly id?: number;
  readonly appID: number;

  // The owner of the first repo when unset.
  readonly account?: string;
  readonly repos?: readonly string[] | 'all';
  readonly permissions?: FakePermissions;

  // The strings that the next mints hand out, before counted ones.
  readonly tokens?: readonly string[];
}

export type InstallationRecord = Readonly<Required<InstallationSeed>>;

export interface TokenSeed {
  readonly token?: string;

  // A token holds a user or an installation.
  readonly user?: string;
  readonly installationID?: number;

  // ISO 8601. A token with none never expires.
  readonly expiresAt?: string;

  // Narrow an installation's.
  readonly repos?: readonly string[];
  readonly permissions?: FakePermissions;
}

export type TokenRecord = Readonly<TokenSeed & { token: string }>;

export interface RepoSeed {
  readonly fullName: string;
  readonly id?: number;
  readonly private?: boolean;
  readonly defaultBranch?: string;
  readonly description?: string | null;
  readonly archived?: boolean;

  // The full name of the repo this one is a fork of.
  readonly parent?: string | null;

  // With none the repo is empty, and git routes answer 409.
  readonly files?: TreeFiles;
}

export type RepoRecord = Readonly<Required<Omit<RepoSeed, 'files'>>>;

export interface CollaboratorKey {
  readonly repo: string;
  readonly login: string;
}

export interface CollaboratorRecord extends CollaboratorKey {
  readonly permission: 'admin' | 'maintain' | 'write' | 'triage' | 'read' | 'none';
}

export interface GitIdentity {
  readonly name: string;
  readonly email: string;

  // ISO 8601.
  readonly date: string;
}

export interface CommitKey {
  readonly repo: string;
  readonly sha: string;
}

export interface CommitSeed {
  readonly repo: string;

  // git's own for the content when unset.
  readonly sha?: string;
  readonly parents?: readonly string[];

  // Changes on top of the first parent.
  readonly files?: TreeFiles;
  readonly message?: string;
  readonly author?: Partial<GitIdentity>;
  readonly committer?: Partial<GitIdentity>;

  // The login that GitHub ties the author and committer to.
  readonly authorLogin?: string | null;
  readonly verified?: boolean;
}

export interface CommitRecord extends CommitKey {
  readonly parents: readonly string[];
  readonly tree: string;

  // The whole tree of the commit.
  readonly files: TreeFiles;
  readonly message: string;
  readonly author: GitIdentity;
  readonly committer: GitIdentity;
  readonly authorLogin: string | null;
  readonly verified: boolean;
}

export interface BranchKey {
  readonly repo: string;
  readonly name: string;
}

export interface BranchSeed extends BranchKey {
  readonly sha?: string;

  // One new commit on the default branch.
  readonly files?: TreeFiles;

  // Classic branch protection.
  readonly requiredChecks?: readonly string[];
}

export interface BranchRecord extends BranchKey {
  readonly sha: string;
  readonly requiredChecks: readonly string[];
}

export interface TagKey {
  readonly repo: string;
  readonly name: string;
}

// A lightweight tag.
export interface TagSeed extends TagKey {
  // The head of the default branch when unset.
  readonly sha?: string;
}

export interface TagRecord extends TagKey {
  readonly sha: string;
}

export interface PullKey {
  readonly repo: string;
  readonly number: number;
}

export interface PullSeed {
  readonly repo: string;
  readonly number?: number;
  readonly id?: number;

  // A branch. With files or a headSHA, the seed adds a commit to it, and creates it when it is
  // missing. The head is `change-<number>` when unset, and a missing one gets an empty commit.
  readonly head?: string;
  readonly files?: TreeFiles;

  // The sha of the commit that the seed adds; git's own when unset.
  readonly headSHA?: string;

  // A fork of the repo, created when it is missing.
  readonly headRepo?: string;
  readonly base?: string;
  readonly baseSHA?: string;
  readonly title?: string;
  readonly body?: string | null;
  readonly user?: string;
  readonly state?: 'open' | 'closed';
  readonly draft?: boolean;
  readonly merged?: boolean;

  // Worked out from the commits when unset.
  readonly mergeable?: boolean | null;
  readonly mergeCommitSHA?: string | null;
  readonly mergedAt?: string | null;
  readonly mergedBy?: string | null;
  readonly closedAt?: string | null;
  readonly createdAt?: string;
  readonly updatedAt?: string;
  readonly labels?: readonly string[];
  readonly maintainerCanModify?: boolean;
  readonly autoMerge?: PullAutoMerge | null;

  // By path, in place of the worked-out patch. null for none.
  readonly patches?: Readonly<Record<string, string | null>>;
}

export interface PullAutoMerge {
  readonly enabledBy: string;
  readonly mergeMethod: 'merge' | 'squash' | 'rebase';
  readonly commitTitle: string;
  readonly commitMessage: string;
}

export interface PullRecord
  extends PullKey, Readonly<Required<Omit<PullSeed, 'repo' | 'number' | 'files' | 'patches'>>> {
  readonly headSHA: string;
  readonly patches: Readonly<Record<string, string | null>>;
}

export type CheckRunConclusion =
  | 'success'
  | 'failure'
  | 'neutral'
  | 'cancelled'
  | 'skipped'
  | 'timed_out'
  | 'action_required';

export interface CheckRunSeed {
  readonly id?: number;
  readonly repo: string;
  readonly sha: string;
  readonly name: string;
  readonly appID?: number | null;

  // The check suite of the run, which a workflow run makes anew for itself. The suite of the app's
  // first run on the commit when unset.
  readonly suiteID?: number;
  readonly status?: 'queued' | 'in_progress' | 'completed';
  readonly conclusion?: CheckRunConclusion | null;
  readonly detailsURL?: string | null;
  readonly externalID?: string | null;
  readonly startedAt?: string;
  readonly completedAt?: string | null;
  readonly title?: string | null;
  readonly summary?: string | null;
  readonly text?: string | null;
}

export type CheckRunRecord = Readonly<Required<CheckRunSeed>>;

export interface StatusSeed {
  readonly id?: number;
  readonly repo: string;
  readonly sha: string;
  readonly context: string;
  readonly state?: 'error' | 'failure' | 'pending' | 'success';
  readonly description?: string | null;
  readonly targetURL?: string | null;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export type StatusRecord = Readonly<Required<StatusSeed>>;
