import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { maxFindings } from './constants.ts';
import { hasOnlyKeys } from './has-only-keys.ts';
import { isGitleaksFinding } from './is-gitleaks-finding.ts';
import { isStepOutcome } from './is-step-outcome.ts';
import type { CheckOutcome, CheckResults, DocsResult } from './types.ts';

const maxChecks = 200;

// Returns the results when the value has exactly the shape that write-check-results writes, and
// undefined for anything else. The value comes from the pull request's code, so it is data until
// it passes.
export function parseCheckResults(value: unknown): CheckResults | undefined {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['version', 'checks', 'docs', 'gitleaksCount', 'gitleaks']) ||
    value['version'] !== 1 ||
    !isDocsResult(value['docs'])
  ) {
    return undefined;
  }

  const checks = value['checks'];
  const gitleaks = value['gitleaks'];
  const gitleaksCount = value['gitleaksCount'];

  if (
    !Array.isArray(checks) ||
    checks.length > maxChecks ||
    !Array.isArray(gitleaks) ||
    gitleaks.length > maxFindings ||
    typeof gitleaksCount !== 'number' ||
    !Number.isSafeInteger(gitleaksCount) ||
    gitleaksCount < gitleaks.length
  ) {
    return undefined;
  }

  const checkOutcomes = checks.filter((check: unknown) => isCheckOutcome(check));
  const findings = gitleaks.filter((finding: unknown) => isGitleaksFinding(finding));

  if (checkOutcomes.length !== checks.length || findings.length !== gitleaks.length) {
    return undefined;
  }

  return {
    version: 1,
    checks: checkOutcomes,
    docs: value['docs'],
    gitleaksCount,
    gitleaks: findings,
  };
}

const docsResults = new Set(['passed', 'failed', 'not-run']);

function isDocsResult(value: unknown): value is DocsResult {
  return typeof value === 'string' && docsResults.has(value);
}

const maxIDLength = 100;
const idPattern = /^[\w.-]+$/u;

function isCheckOutcome(value: unknown): value is CheckOutcome {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, ['id', 'outcome']) &&
    typeof value['id'] === 'string' &&
    value['id'].length <= maxIDLength &&
    idPattern.test(value['id']) &&
    isStepOutcome(value['outcome'])
  );
}
