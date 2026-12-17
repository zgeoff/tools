import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runClaudeCodeGateInProcess } from './run-claude-code-gate-in-process.ts';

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
