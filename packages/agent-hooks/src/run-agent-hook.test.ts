import { expect, onTestFinished, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { $ } from 'bun';
import type { Harness } from './harness.ts';

// These tests start the real hook, because only the process shows how the hook reads its payload
// from stdin and turns a result into an exit code and output. run-skill-gate.test.ts holds the
// gate decisions, which it checks in this process.
async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'agent-hook-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const indexPath = fileURLToPath(new URL('index.ts', import.meta.url));

  const runHook = (
    harness: Harness,
    env: Readonly<Record<string, string>>,
    input: string,
  ): { readonly status: number | null; readonly stdout: string; readonly stderr: string } => {
    const result = spawnSync(
      'bun',
      [
        '--eval',
        `const { runAgentHook } = await import(${JSON.stringify(indexPath)}); await runAgentHook({ harness: ${JSON.stringify(harness)} });`,
      ],
      { encoding: 'utf8', env: { PATH: process.env['PATH'], ...env }, input },
    );

    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  // A project whose rules file gates every test file on the testing skill.
  const prepareProject = async () => {
    const project = join(directory, 'project');

    await mkdir(join(project, '.agents/skills/testing'), { recursive: true });
    await mkdir(join(project, '.claude'), { recursive: true });
    await writeFile(join(project, '.agents/skills/testing/SKILL.md'), '# Testing\n');

    // Codex finds repo skills in .agents/skills, which a repo links to .claude/skills.
    await symlink('../.agents/skills', join(project, '.claude/skills'));

    await writeFile(
      join(project, '.claude/skill-gate.json'),
      JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
    );

    await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

    return project;
  };

  return { directory, runHook, prepareProject };
}

test('it exits 0 with no output when the gate allows the call', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  const result = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'src/a.ts') },
    }),
  );

  expect(result).toStrictEqual({ status: 0, stdout: '', stderr: '' });
});

test('it exits 2 and prints the denial to stderr when the gate denies the call', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  const result = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'src/a.test.ts') },
    }),
  );

  expect(result).toStrictEqual({
    status: 2,
    stdout: '',
    stderr: `Load the \`testing\` skill with the Skill tool before editing ${join(project, 'src/a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  });
});

test('it exits 0 and prints the message as JSON to stdout when the gate warns', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  await writeFile(join(project, '.claude/skill-gate.json'), '{ "gates": [');

  const result = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'src/a.ts') },
    }),
  );

  const warning = expect.stringMatching(
    /^skill-gate: \.claude\/skill-gate\.json is not valid JSON: /u,
  );

  const stdout: unknown = JSON.parse(result.stdout);

  expect({
    status: result.status,
    stdout,
    stderr: result.stderr,
  }).toStrictEqual({
    status: 0,
    stdout: {
      systemMessage: warning,
      hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: warning },
    },
    stderr: '',
  });
});

test('it exits 0 and prints the post-tool message as JSON to stdout after a failed Bash call changed a gated path', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  const transcriptPath = join(ctx.directory, 'session.jsonl');
  const command = 'node scripts/stamp.mjs';

  await writeFile(transcriptPath, '');
  await mkdir(join(project, 'src'), { recursive: true });

  ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: transcriptPath,
      tool_name: 'Bash',
      tool_input: { command },
      tool_use_id: 'toolu_bash_1',
    }),
  );

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const after = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      hook_event_name: 'PostToolUseFailure',
      cwd: project,
      transcript_path: transcriptPath,
      tool_name: 'Bash',
      tool_input: { command },
      tool_use_id: 'toolu_bash_1',
    }),
  );

  const stdout: unknown = JSON.parse(after.stdout);

  expect({
    status: after.status,
    stdout,
    stderr: after.stderr,
  }).toStrictEqual({
    status: 0,
    stdout: {
      hookSpecificOutput: {
        hookEventName: 'PostToolUseFailure',
        additionalContext: expect.stringContaining(
          `this Bash command changed the gated path ${join(project, 'src/a.test.ts')}`,
        ),
      },
    },
    stderr: '',
  });
});

test('it exits 2 with a Codex denial when the harness is codex', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  const result = ctx.runHook(
    'codex',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'rollout-1.jsonl'),
      cwd: project,
      turn_id: 'turn-1',
      model: 'gpt-test',
      hook_event_name: 'PreToolUse',
      tool_name: 'apply_patch',
      tool_use_id: 'call-1',
      tool_input: {
        command: ['*** Begin Patch', '*** Add File: src/a.test.ts', '+x', '*** End Patch'].join(
          '\n',
        ),
      },
    }),
  );

  expect(result).toStrictEqual({
    status: 2,
    stdout: '',
    stderr: `This patch changes a gated path before the session loaded the skills it needs: ${join(project, 'src/a.test.ts')} needs the \`testing\` skill. Load each missing skill by reading its SKILL.md with cat, for example \`cat .agents/skills/<name>/SKILL.md\`, then retry the patch. Change a gated path only with apply_patch, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  });
});

test('it counts a skill folder under the HOME of its environment', async () => {
  const ctx = await setupTest();

  const home = join(ctx.directory, 'home');
  const project = join(ctx.directory, 'project');

  await mkdir(join(home, '.claude/skills/docs-writing'), { recursive: true });
  await writeFile(join(home, '.claude/skills/docs-writing/SKILL.md'), '# Docs writing\n');
  await mkdir(join(project, '.claude'), { recursive: true });

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.md', skills: ['docs-writing'] }] }),
  );

  const result = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project, HOME: home },
    JSON.stringify({
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'README.md') },
    }),
  );

  expect(result).toStrictEqual({
    status: 2,
    stdout: '',
    stderr: `Load the \`docs-writing\` skill with the Skill tool before editing ${join(project, 'README.md')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  });
});

test('it exits 0 with no output when stdin is not JSON', async () => {
  const ctx = await setupTest();

  const result = ctx.runHook('claude-code', { CLAUDE_PROJECT_DIR: ctx.directory }, 'not json');

  expect(result).toStrictEqual({ status: 0, stdout: '', stderr: '' });
});

test('it exits 2 and prints the chex command to stderr when a Bash call runs gh pr create', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  await mkdir(join(project, 'node_modules/@zgeoff/chex'), { recursive: true });

  await writeFile(
    join(project, 'node_modules/@zgeoff/chex/package.json'),
    JSON.stringify({ exports: { './pr': './src/pr/run-pr-command.ts' } }),
  );

  const result = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { command: 'gh pr create --title "feat: add x" --body-file b.md' },
    }),
  );

  expect({ status: result.status, stdout: result.stdout, stderr: result.stderr }).toStrictEqual({
    status: 2,
    stdout: '',
    stderr: expect.stringMatching(
      /^pr-gate: .*\n\nbun x @zgeoff\/chex pr create --title "feat: add x" --body-file b\.md\n$/u,
    ),
  });
});

test('it exits 0 for a gh pr create in a repo whose chex lacks pr, and still denies a gated edit', async () => {
  const ctx = await setupTest();
  const project = await ctx.prepareProject();

  const bash = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { command: 'gh pr create --title "feat: add x" --body-file b.md' },
    }),
  );

  const edit = ctx.runHook(
    'claude-code',
    { CLAUDE_PROJECT_DIR: project },
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'Edit',
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'src/a.test.ts') },
    }),
  );

  expect({ bash: bash.status, edit: edit.status }).toStrictEqual({ bash: 0, edit: 2 });
});
