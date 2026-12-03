import { collectAllowances } from './collect-allowances.ts';
import { collectMainOnlyJobFindings } from './rules/collect-main-only-job-findings.ts';
import { collectMainRunConcurrencyFindings } from './rules/collect-main-run-concurrency-findings.ts';
import { collectMainRunShapeFindings } from './rules/collect-main-run-shape-findings.ts';
import { collectPathFilterFindings } from './rules/collect-path-filter-findings.ts';
import { collectPrGateFindings } from './rules/collect-pr-gate-findings.ts';
import { collectPublishFindings } from './rules/collect-publish-findings.ts';
import { collectReleaseShapeFindings } from './rules/collect-release-shape-findings.ts';
import type { WorkflowRule } from './rules/types.ts';
import { toWorkflowFindings } from './to-workflow-findings.ts';
import type { MovedRepo, WorkflowContext, WorkflowFinding } from './types.ts';

const workflowRules: readonly WorkflowRule[] = [
  collectMainOnlyJobFindings,
  collectPrGateFindings,
  collectMainRunConcurrencyFindings,
  collectMainRunShapeFindings,
  collectReleaseShapeFindings,
  collectPathFilterFindings,
  collectPublishFindings,
];

// The rules of a moved repo that read one workflow file under .github/workflows/, less the findings
// that a chex-allow comment turns off, plus the faults of the comments themselves.
export function collectMovedRepoFindings(
  workflow: WorkflowContext,
  repo: MovedRepo,
): WorkflowFinding[] {
  return toWorkflowFindings(
    workflowRules.flatMap((rule) => rule(workflow, repo)),
    workflow.path,
    collectAllowances(workflow.lines),
  );
}
