import type { RecordedRequest } from '../../server/types.ts';
import type {
  AppRecord,
  BranchRecord,
  BranchRuleRecord,
  CheckRunRecord,
  CollaboratorRecord,
  DeliveryRecord,
  GitIdentity,
  InstallationRecord,
  InterceptHandler,
  IssueCommentRecord,
  IssueRecord,
  PullRecord,
  ReleaseRecord,
  RepoRecord,
  ReviewCommentRecord,
  ReviewRecord,
  ReviewThreadRecord,
  StatusRecord,
  TagRecord,
  TokenRecord,
  UserRecord,
  WorkflowRunRecord,
} from '../types.ts';

export interface FakeSettings {
  // The configured API address, parsed.
  readonly apiURL: URL;
  readonly now: () => number;
  readonly maxPageSize: number;
  readonly maxTreeEntries: number;
}

export interface TreeEntry {
  readonly mode: string;
  readonly sha: string;
}

export interface StoredCommit {
  readonly sha: string;
  readonly parents: readonly string[];
  readonly tree: string;
  readonly message: string;
  readonly author: GitIdentity;
  readonly committer: GitIdentity;
  readonly authorLogin: string | null;
  readonly verified: boolean;
}

// headSHA is the head as last seen, which a closed pull request keeps. A null baseSHA and an
// undefined mergeable follow the branches.
export type StoredPull = Omit<PullRecord, 'baseSHA' | 'mergeable'> & {
  readonly baseSHA: string | null;
  readonly mergeable: boolean | null | undefined;
};

export interface ArchiveToken {
  // The one repo the token opens.
  readonly repo: string;
  readonly expiresAtMs: number;
}

export interface FakeState {
  readonly settings: FakeSettings;
  readonly apps: Map<number, AppRecord>;
  readonly users: Map<string, UserRecord>;
  readonly installations: Map<number, InstallationRecord>;
  readonly tokens: Map<string, TokenRecord>;
  readonly repos: Map<string, RepoRecord>;
  readonly collaborators: Map<string, CollaboratorRecord>;

  // Git objects, by sha. Trees hold one level, by name.
  readonly blobs: Map<string, Uint8Array>;
  readonly trees: Map<string, ReadonlyMap<string, TreeEntry>>;

  // By repo, the shas of the trees and blobs posted to it.
  readonly uploads: Map<string, Set<string>>;

  // By repo, then by sha.
  readonly commits: Map<string, Map<string, StoredCommit>>;
  readonly branches: Map<string, BranchRecord>;
  readonly tags: Map<string, TagRecord>;
  readonly branchRules: Map<number, BranchRuleRecord>;
  readonly pulls: Map<string, StoredPull>;
  readonly checkRuns: Map<number, CheckRunRecord>;
  readonly statuses: Map<number, StatusRecord>;
  readonly issues: Map<string, IssueRecord>;
  readonly issueComments: Map<number, IssueCommentRecord>;
  readonly reviews: Map<number, ReviewRecord>;
  readonly reviewComments: Map<number, ReviewCommentRecord>;
  readonly reviewThreads: Map<string, ReviewThreadRecord>;
  readonly releases: Map<number, ReleaseRecord>;
  readonly workflowRuns: Map<number, WorkflowRunRecord>;
  readonly deliveries: Map<string, DeliveryRecord>;

  // By the token in a private repo's archive URL.
  readonly archiveTokens: Map<string, ArchiveToken>;

  // The highest number that each counter handed out or was given.
  readonly counters: Map<string, number>;
  readonly requests: RecordedRequest[];
  readonly interceptors: InterceptHandler[];

  // How many times the state was reset.
  resets: number;
}
