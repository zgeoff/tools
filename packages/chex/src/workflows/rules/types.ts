import type { MovedRepo, WorkflowContext } from '../types.ts';

export const ruleNames = [
  'main-only-job-in-pr',
  'pr-gate-missing',
  'main-run-concurrency',
  'main-run-shape',
  'release-shape',
  'path-filter',
  'hook-check-missing-in-ci',
  'publish-outside-release',
] as const;

export type RuleName = (typeof ruleNames)[number];

export interface RuleFinding {
  readonly rule: RuleName;

  // Relative to the repo root; the workflow's own path when absent.
  readonly path: string | undefined;

  readonly line: number;

  // Starts with the rule's name and a colon.
  readonly message: string;

  // The 1-based lines of the keys whose chex-allow comment turns the rule off for this finding.
  readonly allowAt: readonly number[];
}

export type WorkflowRule = (workflow: WorkflowContext, repo: MovedRepo) => RuleFinding[];
