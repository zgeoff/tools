export interface IssueKey {
  readonly repo: string;
  readonly number: number;
}

export interface IssueSeed {
  readonly repo: string;
  readonly number?: number;
  readonly id?: number;
  readonly title?: string;
  readonly body?: string | null;
  readonly user?: string;
  readonly state?: 'open' | 'closed';
  readonly labels?: readonly string[];
  readonly createdAt?: string;
  readonly updatedAt?: string;
  readonly closedAt?: string | null;
}

export type IssueRecord = Readonly<Required<IssueSeed>>;

export interface IssueCommentSeed {
  readonly id?: number;
  readonly repo: string;

  // An issue or a pull request.
  readonly number: number;
  readonly body?: string;

  // The repo's owner when unset.
  readonly author?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export type IssueCommentRecord = Readonly<Required<IssueCommentSeed>>;
