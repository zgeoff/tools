import type { StepOutcome } from './types.ts';

const stepOutcomes = new Set(['success', 'failure', 'cancelled', 'skipped']);

export function isStepOutcome(value: unknown): value is StepOutcome {
  return typeof value === 'string' && stepOutcomes.has(value);
}
