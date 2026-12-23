import type { CheckRunConclusion } from '../types.ts';

export interface ReleaseSeed {
  readonly id?: number;
  readonly repo: string;
  readonly tag: string;
  readonly name?: string | null;
  readonly body?: string | null;
  readonly draft?: boolean;
  readonly prerelease?: boolean;

  // The default branch when unset.
  readonly targetCommitish?: string;

  // The repo's owner when unset.
  readonly author?: string;
  readonly createdAt?: string;

  // null for a draft.
  readonly publishedAt?: string | null;
  readonly updatedAt?: string;
}

export type ReleaseRecord = Readonly<Required<ReleaseSeed>>;

export interface WorkflowRunSeed {
  readonly id?: number;
  readonly repo: string;

  // The workflow's file name, such as main.yml.
  readonly workflow?: string;

  // One for each workflow of a repo when unset.
  readonly workflowID?: number;
  readonly name?: string;
  readonly branch?: string;
  readonly sha?: string;
  readonly event?: string;
  readonly status?: 'queued' | 'in_progress' | 'completed' | 'waiting' | 'requested' | 'pending';
  readonly conclusion?: CheckRunConclusion | null;
  readonly runNumber?: number;
  readonly runAttempt?: number;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export type WorkflowRunRecord = Readonly<Required<WorkflowRunSeed>>;

export interface DeliverySeed {
  // A string of digits, which may stand for a number above 2^53.
  readonly id?: string;
  readonly appID: number;
  readonly guid?: string;
  readonly event?: string;
  readonly action?: string | null;
  readonly statusCode?: number;

  // 'OK' for a status code below 400, and 'Invalid HTTP Response' for another, when unset.
  readonly status?: string;
  readonly payload?: unknown;
  readonly deliveredAt?: string;
  readonly redelivery?: boolean;

  // Seconds.
  readonly duration?: number;
  readonly installationID?: number | null;
  readonly repositoryID?: number | null;
}

export type DeliveryRecord = Readonly<Required<DeliverySeed>>;
