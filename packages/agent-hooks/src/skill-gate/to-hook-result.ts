import type { HookResult } from '../types.ts';
import type { GateOutput } from './types.ts';

export function toHookResult(output: GateOutput | null): HookResult {
  if (output === null) {
    return { kind: 'allow' };
  }

  if ('decision' in output) {
    return { kind: 'block', message: output.reason };
  }

  const specific = output.hookSpecificOutput;

  if ('permissionDecision' in specific && specific.permissionDecision === 'deny') {
    return { kind: 'block', message: specific.permissionDecisionReason ?? '' };
  }

  return { kind: 'allow', output };
}
