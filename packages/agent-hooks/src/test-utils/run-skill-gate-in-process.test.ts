import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runClaudeCodeGateInProcess, runSkillGateInProcess } from './run-skill-gate-in-process.ts';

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

test('it passes the session home folder to the gate for a skill only the home folder holds', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gate-in-process-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const home = join(directory, 'home');
  const project = join(directory, 'project');

  await mkdir(join(home, '.claude/skills/docs-writing'), { recursive: true });
  await writeFile(join(home, '.claude/skills/docs-writing/SKILL.md'), '# Docs writing\n');
  await mkdir(join(project, '.claude'), { recursive: true });

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.md', skills: ['docs-writing'] }] }),
  );

  const result = await runClaudeCodeGateInProcess(
    project,
    {
      cwd: project,
      transcript_path: join(directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'README.md') },
    },
    { homeDir: home },
  );

  expect(result).toStrictEqual({
    kind: 'block',
    message: expect.stringContaining('Load the `docs-writing` skill'),
  });
});
