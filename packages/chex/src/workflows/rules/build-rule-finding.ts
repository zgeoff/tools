import type { RuleFinding, RuleName } from './types.ts';

export function buildRuleFinding(
  rule: RuleName,
  line: number,
  text: string,
  allowAt: readonly number[],
): RuleFinding {
  return { rule, path: undefined, line, message: `${rule}: ${text}`, allowAt };
}
