export type ReviewEvent = 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT' | 'PENDING';

export interface ReviewSeed {
  readonly id?: number;
  readonly repo: string;
  readonly number: number;

  // The repo's owner when unset.
  readonly author?: string;
  readonly body?: string;
  readonly event?: ReviewEvent;

  // The pull request's head when unset.
  readonly commitSHA?: string;
  readonly submittedAt?: string;
}

export type ReviewRecord = Readonly<Required<ReviewSeed>>;

export type DiffSide = 'LEFT' | 'RIGHT';

export interface ReviewCommentSeed {
  readonly id?: number;
  readonly repo: string;
  readonly number: number;

  // The path of the comment it replies to when unset. A comment that replies to none needs one.
  readonly path?: string;

  // null for an outdated comment, whose line the diff no longer holds.
  readonly line?: number | null;
  readonly side?: DiffSide;
  readonly startLine?: number | null;
  readonly originalLine?: number;
  readonly originalStartLine?: number | null;

  // The comment this one replies to. A comment that replies to none opens a thread.
  readonly inReplyTo?: number | null;

  // The repo's owner when unset.
  readonly author?: string;
  readonly body?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;

  // The pull request's head when unset.
  readonly commitSHA?: string;
  readonly reviewID?: number | null;
}

export type ReviewCommentRecord = Readonly<Required<ReviewCommentSeed>>;

export interface ReviewThreadRecord {
  readonly id: string;
  readonly repo: string;
  readonly number: number;
  readonly rootCommentID: number;
  readonly isResolved: boolean;
}
