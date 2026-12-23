// The parameters carry GitHub's own names, as the API reads and writes them.
export interface StatusCheckParameter {
  readonly context: string;

  // The app whose check run alone meets the check.
  readonly integration_id?: number;
}

export interface MergeQueueParameters {
  readonly check_response_timeout_minutes: number;
  readonly grouping_strategy: 'ALLGREEN' | 'HEADGREEN';
  readonly max_entries_to_build: number;
  readonly max_entries_to_merge: number;
  readonly merge_method: 'MERGE' | 'SQUASH' | 'REBASE';
  readonly min_entries_to_merge: number;
  readonly min_entries_to_merge_wait_minutes: number;
}

export interface PullRequestRuleParameters {
  readonly allowed_merge_methods?: ('merge' | 'squash' | 'rebase')[];
  readonly dismiss_stale_reviews_on_push: boolean;
  readonly require_code_owner_review: boolean;
  readonly require_last_push_approval: boolean;
  readonly required_approving_review_count: number;
  readonly required_review_thread_resolution: boolean;
  readonly required_reviewers?: {
    minimum_approvals: number;
    file_patterns: string[];
    reviewer: { id: number; type: 'Team' };
  }[];
}

export interface PatternParameters {
  readonly name?: string;
  readonly negate?: boolean;
  readonly operator: 'starts_with' | 'ends_with' | 'contains' | 'regex';
  readonly pattern: string;
}

export interface WorkflowParameter {
  readonly path: string;
  readonly repository_id: number;
  readonly ref?: string;
  readonly sha?: string;
}

export interface CodeScanningParameter {
  readonly alerts_threshold: 'none' | 'errors' | 'errors_and_warnings' | 'all';
  readonly security_alerts_threshold:
    | 'none'
    | 'critical'
    | 'high_or_higher'
    | 'medium_or_higher'
    | 'all';
  readonly tool: string;
}

// Each rule type with the parameters it takes.
export type BranchRule =
  | {
      readonly type:
        | 'creation'
        | 'deletion'
        | 'required_linear_history'
        | 'required_signatures'
        | 'non_fast_forward';
      readonly parameters?: never;
    }
  | {
      readonly type: 'update';
      readonly parameters?: { readonly update_allows_fetch_and_merge: boolean };
    }
  | { readonly type: 'merge_queue'; readonly parameters?: MergeQueueParameters }
  | {
      readonly type: 'required_deployments';
      readonly parameters?: { readonly required_deployment_environments: string[] };
    }
  | { readonly type: 'pull_request'; readonly parameters?: PullRequestRuleParameters }
  | {
      readonly type: 'required_status_checks';
      readonly parameters?: {
        readonly do_not_enforce_on_create?: boolean;
        readonly required_status_checks: StatusCheckParameter[];
        readonly strict_required_status_checks_policy: boolean;
      };
    }
  | {
      readonly type:
        | 'commit_message_pattern'
        | 'commit_author_email_pattern'
        | 'committer_email_pattern'
        | 'branch_name_pattern'
        | 'tag_name_pattern';
      readonly parameters?: PatternParameters;
    }
  | {
      readonly type: 'file_path_restriction';
      readonly parameters?: { readonly restricted_file_paths: string[] };
    }
  | {
      readonly type: 'max_file_path_length';
      readonly parameters?: { readonly max_file_path_length: number };
    }
  | {
      readonly type: 'file_extension_restriction';
      readonly parameters?: { readonly restricted_file_extensions: string[] };
    }
  | {
      readonly type: 'max_file_size';
      readonly parameters?: { readonly max_file_size: number };
    }
  | {
      readonly type: 'workflows';
      readonly parameters?: {
        readonly do_not_enforce_on_create?: boolean;
        readonly workflows: WorkflowParameter[];
      };
    }
  | {
      readonly type: 'code_scanning';
      readonly parameters?: { readonly code_scanning_tools: CodeScanningParameter[] };
    }
  | {
      readonly type: 'copilot_code_review';
      readonly parameters?: {
        readonly review_draft_pull_requests?: boolean;
        readonly review_on_push?: boolean;
      };
    };

export type BranchRuleSeed = BranchRule & {
  readonly id?: number;
  readonly repo: string;
  readonly branch: string;
};

export type BranchRuleRecord = BranchRuleSeed & { readonly id: number };
