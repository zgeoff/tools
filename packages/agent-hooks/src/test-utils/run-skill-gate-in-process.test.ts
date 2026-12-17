import { expect, onTestFinished, test } from 'bun:test';
import { runSkillGateInProcess } from './run-skill-gate-in-process.ts';

test('it allows a payload the gate cannot parse', async () => {
  const result = await runSkillGateInProcess({
    harness: 'claude-code',
    payload: null,
    env: { CLAUDE_PROJECT_DIR: '/work/project' },
  });

  expect(result).toStrictEqual({ kind: 'allow' });
});

test('it leaves no GIT_OPTIONAL_LOCKS behind once the test finishes', async () => {
  const original = process.env['GIT_OPTIONAL_LOCKS'];

  // A payload the gate parses, so that it reaches the point where the gate sets the variable.
  await runSkillGateInProcess({
    harness: 'claude-code',
    payload: {
      cwd: '/work/project',
      transcript_path: '/work/transcript.jsonl',
      hook_event_name: 'PreToolUse',
      tool_input: { file_path: '/work/project/a.ts' },
    },
    env: { CLAUDE_PROJECT_DIR: '/work/project' },
  });

  expect(process.env['GIT_OPTIONAL_LOCKS']).toBe('0');

  // The preload resets the variable in an afterEach hook, which runs before this one.
  onTestFinished(() => {
    expect(process.env['GIT_OPTIONAL_LOCKS']).toBe(original);
  });
});
