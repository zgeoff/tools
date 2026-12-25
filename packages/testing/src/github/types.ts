import type { Clock } from '@zgeoff/std';
import type { RequestHandler } from 'msw';
import type { RecordedRequest, StartStubServerOptions, StubServer } from '../server/types.ts';
import type {
  AppRecord,
  AppSeed,
  BranchKey,
  BranchRecord,
  BranchRuleRecord,
  BranchRuleSeed,
  BranchSeed,
  CheckRunRecord,
  CheckRunSeed,
  CollaboratorKey,
  CollaboratorRecord,
  CommitKey,
  CommitRecord,
  CommitSeed,
  DeliveryRecord,
  DeliverySeed,
  InstallationRecord,
  InstallationSeed,
  IssueCommentRecord,
  IssueCommentSeed,
  IssueKey,
  IssueRecord,
  IssueSeed,
  PullKey,
  PullRecord,
  PullSeed,
  ReleaseRecord,
  ReleaseSeed,
  RepoRecord,
  RepoSeed,
  ReviewCommentRecord,
  ReviewCommentSeed,
  ReviewRecord,
  ReviewSeed,
  ReviewThreadRecord,
  StatusRecord,
  StatusSeed,
  TagKey,
  TagRecord,
  TagSeed,
  TokenRecord,
  TokenSeed,
  UserRecord,
  UserSeed,
  WorkflowRunRecord,
  WorkflowRunSeed,
} from './records/types.ts';

export type * from './records/types.ts';

export interface FakeGitHubOptions {
  // Where the API answers through msw; 'https://api.github.com' when unset. A GitHub Enterprise
  // address ends in /api/v3, and its GraphQL endpoint is then /api/graphql on the same host.
  readonly apiURL?: string;
  readonly clock?: Pick<Clock, 'now'>;

  // 100 when unset, as on GitHub.
  readonly maxPageSize?: number;

  // 100_000 when unset; a longer tree answers truncated: true.
  readonly maxTreeEntries?: number;
}

export interface FakeGitHub extends FakeGitHubRecords {
  // msw handlers for the API, GraphQL, raw file downloads and source archives.
  readonly handlers: readonly RequestHandler[];

  // The API, GraphQL and source archives on a loopback server.
  readonly startServer: (options?: StartStubServerOptions) => StubServer;

  // Through either door, in arrival order.
  readonly requests: readonly RecordedRequest[];

  // Wraps the fake until reset. The newest wrapper runs first, and all run before the access check.
  // answer() gives the fake's own answer.
  readonly intercept: (handle: InterceptHandler) => void;

  // No records, requests or wrappers, and every counter at its start.
  readonly reset: () => void;
}

export type InterceptHandler = (
  request: Request,
  answer: () => Promise<Response>,
) => Response | Promise<Response>;

export interface FakeRecords<Seed, Key, Value> {
  // Throws when the key exists.
  readonly seed: (input: Seed) => Value;
  readonly read: (key: Key) => Value | undefined;

  // Oldest first.
  readonly list: (filter?: Partial<Value>) => readonly Value[];

  // Throws when the key is missing.
  readonly update: (key: Key, changes: Partial<Seed>) => Value;
}

export interface FakeGitHubRecords {
  readonly apps: FakeRecords<AppSeed, number, AppRecord>;
  readonly users: FakeRecords<UserSeed, string, UserRecord>;
  readonly installations: FakeRecords<InstallationSeed, number, InstallationRecord>;
  readonly tokens: FakeRecords<TokenSeed, string, TokenRecord>;
  readonly repos: FakeRecords<RepoSeed, string, RepoRecord>;
  readonly collaborators: FakeRecords<CollaboratorRecord, CollaboratorKey, CollaboratorRecord>;
  readonly commits: FakeRecords<CommitSeed, CommitKey, CommitRecord>;
  readonly branches: FakeRecords<BranchSeed, BranchKey, BranchRecord>;
  readonly tags: FakeRecords<TagSeed, TagKey, TagRecord>;
  readonly branchRules: FakeRecords<BranchRuleSeed, number, BranchRuleRecord>;
  readonly pulls: FakeRecords<PullSeed, PullKey, PullRecord>;
  readonly checkRuns: FakeRecords<CheckRunSeed, number, CheckRunRecord>;
  readonly statuses: FakeRecords<StatusSeed, number, StatusRecord>;
  readonly issues: FakeRecords<IssueSeed, IssueKey, IssueRecord>;
  readonly issueComments: FakeRecords<IssueCommentSeed, number, IssueCommentRecord>;
  readonly reviews: FakeRecords<ReviewSeed, number, ReviewRecord>;
  readonly reviewComments: FakeRecords<ReviewCommentSeed, number, ReviewCommentRecord>;

  // A root review comment makes its thread, so a thread has no seed.
  readonly reviewThreads: Omit<
    FakeRecords<Pick<ReviewThreadRecord, 'isResolved'>, string, ReviewThreadRecord>,
    'seed'
  >;
  readonly releases: FakeRecords<ReleaseSeed, number, ReleaseRecord>;
  readonly workflowRuns: FakeRecords<WorkflowRunSeed, number, WorkflowRunRecord>;
  readonly deliveries: FakeRecords<DeliverySeed, string, DeliveryRecord>;
}
