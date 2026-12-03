import { collectAllowances } from './collect-allowances.ts';
import { collectHookCheckFindings } from './rules/collect-hook-check-findings.ts';
import { toWorkflowFindings } from './to-workflow-findings.ts';
import type { HookFile, MovedRepo, WorkflowFinding } from './types.ts';

// The pre-push hook's findings, in the lefthook file that holds the hook.
export function collectHookFindings(hook: HookFile, repo: MovedRepo): WorkflowFinding[] {
  return toWorkflowFindings(
    collectHookCheckFindings(hook, repo),
    hook.path,
    collectAllowances(hook.lines),
  );
}
