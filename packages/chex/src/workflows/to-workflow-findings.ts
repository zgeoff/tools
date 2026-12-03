import type { RuleFinding } from './rules/types.ts';
import type { Allowances, WorkflowFinding } from './types.ts';

// The findings of a file less those that a chex-allow comment turns off, plus the faults of the
// file's comments.
export function toWorkflowFindings(
  findings: readonly RuleFinding[],
  path: string,
  allowances: Allowances,
): WorkflowFinding[] {
  return [
    ...allowances.faults.map((fault) => ({ path, ...fault })),
    ...findings
      .filter(
        (finding) =>
          !finding.allowAt.some((line) => allowances.covered.has(`${finding.rule}:${line}`)),
      )
      .map((finding) => ({
        path: finding.path ?? path,
        line: finding.line,
        message: finding.message,
      })),
  ];
}
