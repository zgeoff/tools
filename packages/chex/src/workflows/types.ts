import type { CIPlanOutcome } from '../ci-plan/parse-ci-plan.ts';
import type { ChecksProfile } from './read-checks-profile.ts';

// A repo that calls the shared checks.yml of zgeoff/tools has moved to the two-workflow CI. tools
// itself has moved once it calls its own copy by local path.
export type RepoMove = 'none' | 'shared' | 'tools';

export interface Allowances {
  // The rule and the 1-based line of the key that the comment covers, as `rule:line`.
  readonly covered: ReadonlySet<string>;

  // The lines of comments that name an unknown rule or give no reason, each with its message.
  readonly faults: readonly Omit<WorkflowFinding, 'path'>[];
}

export interface HookFile {
  readonly path: string;
  readonly lines: readonly string[];
  readonly document: unknown;
}

export interface MovedRepo {
  readonly move: Exclude<RepoMove, 'none'>;

  // What `.github/ci.yml` and package.json make of the repo's plan.
  readonly plan: CIPlanOutcome;

  readonly packageScripts: Readonly<Record<string, string>> | undefined;

  // The lines of `.github/ci.yml`, empty when the repo has none.
  readonly planLines: readonly string[];
}

export interface RepoState {
  readonly move: RepoMove;

  // Set when the repo has moved.
  readonly repo: MovedRepo | undefined;

  readonly hooks: readonly HookFile[];
}

export interface WorkflowContext {
  readonly path: string;
  readonly profile: ChecksProfile | undefined;

  // Whether the repo has moved to the two-workflow CI, which swaps the profile rule for the lint
  // rules of a moved repo.
  readonly repoMove: RepoMove;
  readonly workflow: unknown;
  readonly lines: readonly string[];
  readonly jobs: readonly Job[];
  readonly triggers: ReadonlySet<string>;
}

export interface Job {
  readonly id: string;
  readonly definition: unknown;
  readonly line: number;
}

export interface WorkflowFinding {
  // Relative to the repo root.
  readonly path: string;

  readonly line: number;
  readonly message: string;
}
