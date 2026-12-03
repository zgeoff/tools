export type StepOutcome = 'success' | 'failure' | 'cancelled' | 'skipped';

export type DocsResult = 'passed' | 'failed' | 'not-run';

export interface CheckOutcome {
  readonly id: string;

  readonly outcome: StepOutcome;
}

// A gitleaks finding without the secret or the text that matched it.
export interface GitleaksFinding {
  readonly file: string;

  readonly startLine: number;

  readonly ruleId: string;

  readonly commit: string;
}

export interface CheckResults {
  readonly version: 1;

  readonly checks: readonly CheckOutcome[];

  readonly docs: DocsResult;

  // The findings gitleaks reported, which can exceed the length of `gitleaks` when the payload had
  // to be cut down.
  readonly gitleaksCount: number;

  readonly gitleaks: readonly GitleaksFinding[];
}
