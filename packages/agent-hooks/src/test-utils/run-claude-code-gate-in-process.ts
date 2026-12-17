import type { HookResult } from '../types.ts';
import { runSkillGateInProcess } from './run-skill-gate-in-process.ts';

export interface ClaudeCodeHome {
  // The HOME of the session; undefined when the session sets none.
  readonly homeDir?: string;
}

// Runs the gate as Claude Code starts it: with the CLAUDE_PROJECT_DIR that the session names, or
// none when projectDir is undefined, and the home folder when the test passes one.
export function runClaudeCodeGateInProcess(
  projectDir: string | undefined,
  payload: unknown,
  home: ClaudeCodeHome = {},
): Promise<HookResult> {
  return runSkillGateInProcess({
    harness: 'claude-code',
    payload,
    env: {
      ...(projectDir === undefined ? {} : { CLAUDE_PROJECT_DIR: projectDir }),
      ...(home.homeDir === undefined ? {} : { HOME: home.homeDir }),
    },
  });
}
