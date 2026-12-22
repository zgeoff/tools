import { z } from 'zod';
import type { BranchRule } from './types.ts';

const statusCheck = z.strictObject({
  context: z.string(),
  integration_id: z.number().optional(),
});

const pattern = z.strictObject({
  name: z.string().optional(),
  negate: z.boolean().optional(),
  operator: z.enum(['starts_with', 'ends_with', 'contains', 'regex']),
  pattern: z.string(),
});

const workflow = z.strictObject({
  path: z.string(),
  repository_id: z.number(),
  ref: z.string().optional(),
  sha: z.string().optional(),
});

const codeScanningTool = z.strictObject({
  alerts_threshold: z.enum(['none', 'errors', 'errors_and_warnings', 'all']),
  security_alerts_threshold: z.enum([
    'none',
    'critical',
    'high_or_higher',
    'medium_or_higher',
    'all',
  ]),
  tool: z.string(),
});

const requiredReviewer = z.strictObject({
  minimum_approvals: z.number(),
  file_patterns: z.array(z.string()),
  reviewer: z.strictObject({ id: z.number(), type: z.literal('Team') }),
});

const none = z.never();

// The parameters each rule type takes, for a change that names no type of its own.
export const parametersSchema: Readonly<Record<BranchRule['type'], z.ZodType>> = {
  creation: none,
  deletion: none,
  required_linear_history: none,
  required_signatures: none,
  non_fast_forward: none,
  update: z.strictObject({ update_allows_fetch_and_merge: z.boolean() }),
  merge_queue: z.strictObject({
    check_response_timeout_minutes: z.number(),
    grouping_strategy: z.enum(['ALLGREEN', 'HEADGREEN']),
    max_entries_to_build: z.number(),
    max_entries_to_merge: z.number(),
    merge_method: z.enum(['MERGE', 'SQUASH', 'REBASE']),
    min_entries_to_merge: z.number(),
    min_entries_to_merge_wait_minutes: z.number(),
  }),
  required_deployments: z.strictObject({
    required_deployment_environments: z.array(z.string()),
  }),
  pull_request: z.strictObject({
    allowed_merge_methods: z.array(z.enum(['merge', 'squash', 'rebase'])).optional(),
    dismiss_stale_reviews_on_push: z.boolean(),
    require_code_owner_review: z.boolean(),
    require_last_push_approval: z.boolean(),
    required_approving_review_count: z.number(),
    required_review_thread_resolution: z.boolean(),
    required_reviewers: z.array(requiredReviewer).optional(),
  }),
  required_status_checks: z.strictObject({
    do_not_enforce_on_create: z.boolean().optional(),
    required_status_checks: z.array(statusCheck),
    strict_required_status_checks_policy: z.boolean(),
  }),
  commit_message_pattern: pattern,
  commit_author_email_pattern: pattern,
  committer_email_pattern: pattern,
  branch_name_pattern: pattern,
  tag_name_pattern: pattern,
  file_path_restriction: z.strictObject({ restricted_file_paths: z.array(z.string()) }),
  max_file_path_length: z.strictObject({ max_file_path_length: z.number() }),
  file_extension_restriction: z.strictObject({ restricted_file_extensions: z.array(z.string()) }),
  max_file_size: z.strictObject({ max_file_size: z.number() }),
  workflows: z.strictObject({
    do_not_enforce_on_create: z.boolean().optional(),
    workflows: z.array(workflow),
  }),
  code_scanning: z.strictObject({ code_scanning_tools: z.array(codeScanningTool) }),
  copilot_code_review: z.strictObject({
    review_draft_pull_requests: z.boolean().optional(),
    review_on_push: z.boolean().optional(),
  }),
};
