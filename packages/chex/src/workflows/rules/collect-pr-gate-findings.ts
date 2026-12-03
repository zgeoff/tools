import { findMember } from '../find-member.ts';
import { getTopLevelLine } from '../get-top-level-line.ts';
import type { MovedRepo, WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { collectConditionTerms } from './collect-condition-terms.ts';
import { collectNeeds } from './collect-needs.ts';
import { isWorkflowCall } from './is-workflow-call.ts';
import type { RuleFinding } from './types.ts';

export function collectPrGateFindings(workflow: WorkflowContext, repo: MovedRepo): RuleFinding[] {
  if (!workflow.path.endsWith('/pr.yml')) {
    return [];
  }

  const jobsLine = getTopLevelLine(workflow.lines, 'jobs');
  const checks = workflow.jobs.find((job) => job.id === 'checks');
  const gate = workflow.jobs.find((job) => job.id === 'pr');
  const faults: { line: number; text: string }[] = [];

  if (
    checks === undefined ||
    !isWorkflowCall(findMember(checks.definition, 'uses'), 'checks.yml', repo.move)
  ) {
    faults.push({
      line: checks?.line ?? jobsLine,
      text: 'no job `checks` calls checks.yml; add `checks: { uses: zgeoff/tools/.github/workflows/checks.yml@<sha> }`',
    });
  }

  if (
    gate === undefined ||
    !isWorkflowCall(findMember(gate.definition, 'uses'), 'pr-gate.yml', repo.move)
  ) {
    faults.push({
      line: gate?.line ?? jobsLine,
      text: 'no job `pr` calls pr-gate.yml; add it, since the ruleset requires `pr / checks`',
    });
  } else {
    const needs = collectNeeds(gate);
    const missing = workflow.jobs.filter((job) => job !== gate && !needs.includes(job.id));
    const terms = collectConditionTerms(findMember(gate.definition, 'if'));
    const needsInput = findMember(findMember(gate.definition, 'with'), 'needs');

    if (missing.length > 0) {
      faults.push({
        line: gate.line,
        text: `job \`pr\` does not need ${missing.map((job) => job.id).join(', ')}; list every other job in its needs, so a failure or a skip there reaches the gate`,
      });
    }

    if (terms?.length !== 1 || terms[0] !== 'always()') {
      faults.push({
        line: gate.line,
        text: 'job `pr` has no `if: always()` alone, so a failed job skips the gate instead of failing it, or another term skips it after one; set `if: always()`',
      });
    }

    if (
      typeof needsInput !== 'string' ||
      needsInput.replaceAll(/\s+/gu, '') !== `\${{toJSON(needs)}}`
    ) {
      faults.push({
        line: gate.line,
        text: `job \`pr\` does not pass \`needs: \${{ toJSON(needs) }}\` to pr-gate.yml; pass it in \`with\`, so the gate reads every result`,
      });
    }
  }

  return faults.map((fault) =>
    buildRuleFinding('pr-gate-missing', fault.line, fault.text, [fault.line]),
  );
}
