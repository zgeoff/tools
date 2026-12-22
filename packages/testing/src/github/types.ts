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
  InstallationRecord,
  InstallationSeed,
  PullKey,
  PullRecord,
  PullSeed,
  RepoRecord,
  RepoSeed,
  StatusRecord,
  StatusSeed,
  TokenRecord,
  TokenSeed,
  UserRecord,
  UserSeed,
} from './records/types.ts';

export type * from './records/types.ts';

export interface FakeGitHubOptions {
  // Where the API answers through msw; 'https://api.github.com' when unset. A GitHub Enterprise
  // address ends in /api/v3.
  readonly apiURL?: string;
  readonly clock?: Pick<Clock, 'now'>;

  // 100 when unset, as on GitHub.
  readonly maxPageSize?: number;

  // 100_000 when unset; a longer tree answers truncated: true.
  readonly maxTreeEntries?: number;
}

export interface FakeGitHub extends FakeGitHubRecords {
  // msw handlers for the API and raw file downloads.
  readonly handlers: readonly RequestHandler[];

  // The API on a loopback server.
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
  readonly branchRules: FakeRecords<BranchRuleSeed, number, BranchRuleRecord>;
  readonly pulls: FakeRecords<PullSeed, PullKey, PullRecord>;
  readonly checkRuns: FakeRecords<CheckRunSeed, number, CheckRunRecord>;
  readonly statuses: FakeRecords<StatusSeed, number, StatusRecord>;
}
