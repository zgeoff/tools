import { expect, test } from 'bun:test';
import { toHookResult } from './to-hook-result.ts';

test('it allows a call that the gate has no output for', () => {
  expect(toHookResult(null)).toStrictEqual({ kind: 'allow' });
});

test('it blocks with the reason of a denial', () => {
  expect(
    toHookResult({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'Load the `testing` skill first.',
      },
    }),
  ).toStrictEqual({ kind: 'block', message: 'Load the `testing` skill first.' });
});

test('it allows a call and keeps a warning as its output', () => {
  const output = {
    systemMessage: 'skill-gate: a warning',
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: 'skill-gate: a warning' },
  } as const;

  expect(toHookResult(output)).toStrictEqual({ kind: 'allow', output });
});
