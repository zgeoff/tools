import { expect, test } from 'bun:test';
import { isGitleaksFinding } from './is-gitleaks-finding.ts';

function setupTest() {
  const finding = { file: 'src/a.ts', startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' };

  return { finding };
}

test('it accepts a finding with the four fields', () => {
  const ctx = setupTest();

  expect(isGitleaksFinding(ctx.finding)).toBeTrue();
});

test.each<[string, Record<string, unknown>]>([
  ['a command substitution in the file', { file: '$(sample).txt' }],
  ['a backtick in the file', { file: 'a`id`.txt' }],
  ['a newline in the file', { file: 'a\nb.txt' }],
  ['a lone surrogate in the file', { file: 'a\uD800.txt' }],
  ['a command substitution in the rule', { ruleId: '$(id)' }],
  ['a file over 1024 characters', { file: 'a'.repeat(1025) }],
  ['an extra key', { secret: 'hunter2' }],
  ['a negative line', { startLine: -1 }],
  ['a commit that is not hexadecimal', { commit: '$(id)' }],
])('it rejects a finding with %s', (_name, patch) => {
  const ctx = setupTest();

  expect(isGitleaksFinding({ ...ctx.finding, ...patch })).toBeFalse();
});
