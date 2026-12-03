import { collectConditionTerms } from './collect-condition-terms.ts';

// What the release job must hold, as terms without whitespace. !cancelled() lets the job run when a
// test job was skipped for its files, and the two contains() terms stop it after a failed or
// cancelled test job.
const requiredTerms = [
  "github.event_name=='push'",
  '!cancelled()',
  "!contains(needs.*.result,'failure')",
  "!contains(needs.*.result,'cancelled')",
];

// Whether the condition runs a job only on a push, after every job it needs succeeded or was
// skipped.
export function isReleaseCondition(condition: unknown): boolean {
  const terms = collectConditionTerms(condition);

  return terms !== undefined && requiredTerms.every((term) => terms.includes(term));
}
