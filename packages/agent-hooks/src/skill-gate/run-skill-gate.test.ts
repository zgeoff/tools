import { expect, onTestFinished, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { $ } from 'bun';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'skill-gate-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const indexPath = fileURLToPath(new URL('../index.ts', import.meta.url));

  const hookArgs = [
    '--eval',
    `const { runAgentHook } = await import(${JSON.stringify(indexPath)}); await runAgentHook({ harness: 'claude-code' });`,
  ];

  const codexHookArgs = [
    '--eval',
    `const { runAgentHook } = await import(${JSON.stringify(indexPath)}); await runAgentHook({ harness: 'codex' });`,
  ];

  // A repo that Codex works in keeps its skills in .agents/skills and links .claude/skills to them.
  const prepareCodexProject = async () => {
    const project = join(directory, 'project');

    await mkdir(join(project, '.agents/skills/testing'), { recursive: true });
    await mkdir(join(project, 'src'), { recursive: true });
    await writeFile(join(project, '.agents/skills/testing/SKILL.md'), '# Testing\n');
    await mkdir(join(project, '.claude'), { recursive: true });

    await writeFile(
      join(project, '.claude/skill-gate.json'),
      JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
    );

    // Codex finds repo skills in .agents/skills, which a repo links to .claude/skills.
    await symlink('../.agents/skills', join(project, '.claude/skills'));

    await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

    const runHook = (
      event: Readonly<Record<string, unknown>>,
      env?: Readonly<Record<string, string>>,
    ) =>
      spawnSync('bun', codexHookArgs, {
        encoding: 'utf8',
        env: { PATH: process.env['PATH'], ...(env ?? { CLAUDE_PROJECT_DIR: project }) },
        input: JSON.stringify({
          session_id: 'session-1',
          transcript_path: join(directory, 'rollout-1.jsonl'),
          cwd: project,
          turn_id: 'turn-1',
          model: 'gpt-test',
          ...event,
        }),
      });

    const patch = (...headers: readonly string[]) => ({
      cwd: project,
      hook_event_name: 'PreToolUse',
      tool_name: 'apply_patch',
      tool_use_id: 'call-1',
      tool_input: { command: ['*** Begin Patch', ...headers, '*** End Patch'].join('\n') },
    });

    const bash = (event: 'PreToolUse' | 'PostToolUse', command: string, toolUseID = 'call-1') => ({
      cwd: project,
      hook_event_name: event,
      tool_name: 'Bash',
      tool_use_id: toolUseID,
      tool_input: { command },
    });

    return { directory, project, runHook, patch, bash };
  };

  const runHook = (project: string, event: Readonly<Record<string, unknown>>) =>
    spawnSync('bun', hookArgs, {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
      input: JSON.stringify({
        hook_event_name: 'PreToolUse',
        cwd: project,
        transcript_path: join(directory, 'transcript.jsonl'),
        ...event,
      }),
    });

  return { directory, hookArgs, codexHookArgs, prepareCodexProject, runHook };
}

test('it denies a test file edit until the session loads both testing skills', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, '.claude/skills/project-testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skills/project-testing/SKILL.md'),
    '# Project testing\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing', 'project-testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`project-testing\` skill with the Skill tool before editing ${join(ctx.directory, 'src/a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it allows a test file edit once the session loads both testing skills', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, '.claude/skills/project-testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skills/project-testing/SKILL.md'),
    '# Project testing\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing', 'project-testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_2","name":"Skill","input":{"skill":"project-testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_2","content":"Launching skill: project-testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it allows a subagent edit once the subagent loads both testing skills', async () => {
  const ctx = await setupTest();

  await Promise.all([
    mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true }),
    mkdir(join(ctx.directory, '.claude/skills/project-testing'), { recursive: true }),
    mkdir(join(ctx.directory, 'transcripts/session-1/subagents'), { recursive: true }),
  ]);

  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skills/project-testing/SKILL.md'),
    '# Project testing\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing', 'project-testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcripts/session-1/subagents/agent-a1b2c3.jsonl'),
    [
      '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","isSidechain":true,"message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"tool_use","id":"toolu_2","name":"Skill","input":{"skill":"project-testing"}}]}}',
      '{"type":"user","isSidechain":true,"message":{"content":[{"type":"tool_result","tool_use_id":"toolu_2","content":"Launching skill: project-testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'transcripts/session-1.jsonl'),
      agent_id: 'a1b2c3',
      agent_type: 'general-purpose',
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it denies a subagent edit when only the main session loaded the skills', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, 'transcripts/session-1/subagents'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcripts/session-1.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  await writeFile(
    join(ctx.directory, 'transcripts/session-1/subagents/agent-a1b2c3.jsonl'),
    '{"type":"user","isSidechain":true,"message":{"content":"Write src/a.test.ts"}}',
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'transcripts/session-1.jsonl'),
      agent_id: 'a1b2c3',
      agent_type: 'general-purpose',
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`testing\` skill with the Skill tool before editing ${join(ctx.directory, 'src/a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it allows a workflow subagent edit once the subagent loads both testing skills', async () => {
  const ctx = await setupTest();

  await Promise.all([
    mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true }),
    mkdir(join(ctx.directory, '.claude/skills/project-testing'), { recursive: true }),
    mkdir(join(ctx.directory, 'transcripts/session-1/subagents/workflows/wf_5c7e21d0-9ab'), {
      recursive: true,
    }),
  ]);

  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skills/project-testing/SKILL.md'),
    '# Project testing\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing', 'project-testing'] }] }),
  );

  await writeFile(
    join(
      ctx.directory,
      'transcripts/session-1/subagents/workflows/wf_5c7e21d0-9ab/agent-a4d2e9f1.jsonl',
    ),
    [
      '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","isSidechain":true,"message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"tool_use","id":"toolu_2","name":"Skill","input":{"skill":"project-testing"}}]}}',
      '{"type":"user","isSidechain":true,"message":{"content":[{"type":"tool_result","tool_use_id":"toolu_2","content":"Launching skill: project-testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'transcripts/session-1.jsonl'),
      agent_id: 'a4d2e9f1',
      agent_type: 'general-purpose',
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it denies a workflow subagent edit when the subagent loads one of the testing skills', async () => {
  const ctx = await setupTest();

  await Promise.all([
    mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true }),
    mkdir(join(ctx.directory, '.claude/skills/project-testing'), { recursive: true }),
    mkdir(join(ctx.directory, 'transcripts/session-1/subagents/workflows/wf_5c7e21d0-9ab'), {
      recursive: true,
    }),
  ]);

  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skills/project-testing/SKILL.md'),
    '# Project testing\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing', 'project-testing'] }] }),
  );

  await writeFile(
    join(
      ctx.directory,
      'transcripts/session-1/subagents/workflows/wf_5c7e21d0-9ab/agent-a4d2e9f1.jsonl',
    ),
    [
      '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","isSidechain":true,"message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'transcripts/session-1.jsonl'),
      agent_id: 'a4d2e9f1',
      agent_type: 'general-purpose',
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`project-testing\` skill with the Skill tool before editing ${join(ctx.directory, 'src/a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it denies a subagent edit when the subagent has no transcript', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, 'transcripts'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcripts/session-1.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'transcripts/session-1.jsonl'),
      agent_id: 'a1b2c3',
      agent_type: 'general-purpose',
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`testing\` skill with the Skill tool before editing ${join(ctx.directory, 'src/a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it denies a subagent edit whose agent id climbs out of the subagents folder', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, 'transcripts'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcripts/session-1.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      session_id: 'session-1',
      transcript_path: join(ctx.directory, 'transcripts/session-1.jsonl'),
      agent_id: 'x/../../../session-1',
      agent_type: 'general-purpose',
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`testing\` skill with the Skill tool before editing ${join(ctx.directory, 'src/a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it denies an edit after a compaction and says to load the skills again', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"system","subtype":"compact_boundary","content":"Conversation compacted","compactMetadata":{"trigger":"manual"}}',
      '{"type":"attachment","attachment":{"type":"invoked_skills","skills":[{"name":"testing","path":"projectSettings:testing","content":"# Testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`testing\` skill again with the Skill tool before editing ${join(ctx.directory, 'src/a.test.ts')}, then retry the edit. This session was compacted, and a skill loaded before the compaction no longer counts. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it stays silent in a repo without a rules file', async () => {
  const ctx = await setupTest();

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'src/a.test.ts') },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it warns and allows the edit when a rule names a skill the repo does not have', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.md', skills: ['docs-writing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'README.md') },
    }),
  });

  const warning =
    'skill-gate: the rule "**/*.md" in .claude/skill-gate.json names the skill "docs-writing", but no skills folder that this session loads from holds docs-writing/SKILL.md. Fix the rule or add the skill; until then the gate skips that skill.';

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    systemMessage: warning,
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: warning },
  });
});

test('it denies an edit until the session loads a skill that only ~/.claude/skills holds', async () => {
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

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project, HOME: home },
    input: JSON.stringify({
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'README.md') },
    }),
  });

  expect({ status: result.status, stdout: result.stdout, stderr: result.stderr }).toStrictEqual({
    status: 2,
    stdout: '',
    stderr: `Load the \`docs-writing\` skill with the Skill tool before editing ${join(project, 'README.md')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  });
});

test('it warns and allows a Claude Code edit when only ~/.agents/skills holds the skill', async () => {
  const ctx = await setupTest();

  const home = join(ctx.directory, 'home');
  const project = join(ctx.directory, 'project');

  await mkdir(join(home, '.agents/skills/docs-writing'), { recursive: true });
  await writeFile(join(home, '.agents/skills/docs-writing/SKILL.md'), '# Docs writing\n');
  await mkdir(join(project, '.claude'), { recursive: true });

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.md', skills: ['docs-writing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project, HOME: home },
    input: JSON.stringify({
      cwd: project,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(project, 'README.md') },
    }),
  });

  const warning =
    'skill-gate: the rule "**/*.md" in .claude/skill-gate.json names the skill "docs-writing", but no skills folder that this session loads from holds docs-writing/SKILL.md. Fix the rule or add the skill; until then the gate skips that skill.';

  const output: unknown = JSON.parse(result.stdout);

  expect({ status: result.status, output }).toStrictEqual({
    status: 0,
    output: {
      systemMessage: warning,
      hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: warning },
    },
  });
});

test('it warns and allows the edit when the rules file is not JSON', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skill-gate.json'), '{ "gates": [');

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'src/a.ts') },
    }),
  });

  expect(result.status).toBe(0);

  expect(result.stdout).toStartWith(
    '{"systemMessage":"skill-gate: .claude/skill-gate.json is not valid JSON: ',
  );

  expect(result.stdout).toInclude(
    '"hookSpecificOutput":{"hookEventName":"PreToolUse","additionalContext":"skill-gate: .claude/skill-gate.json is not valid JSON: ',
  );
});

test('it allows a file outside the project', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'project/.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, 'project/.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, 'project/.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: join(ctx.directory, 'project') },
    input: JSON.stringify({
      cwd: join(ctx.directory, 'project'),
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'scratch/a.test.ts') },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it reads the project root from the payload cwd when CLAUDE_PROJECT_DIR is unset', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'] },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'a.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`testing\` skill with the Skill tool before editing ${join(ctx.directory, 'a.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it stays silent on a Bash command that writes no file', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'ls' },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it gates a project file whose name starts with two dots', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, '..dots.test.ts') },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `Load the \`testing\` skill with the Skill tool before editing ${join(ctx.directory, '..dots.test.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test.each([
  ["sed -i 's/oldName/newName/' src/a.test.ts"],
  ["echo 'export {};' > src/a.test.ts"],
  ["echo 'export {};' >> src/a.test.ts"],
  ["printf 'export {};' | tee src/a.test.ts"],
  ['cp drafts/a.ts src/a.test.ts'],
  ['mv drafts/a.ts src/a.test.ts'],
  ["cd src && sed -i.bak -e 's/oldName/newName/' a.test.ts"],
  [`python3 -c "open('src/a.test.ts', 'w').write('export {};')"`],
  [`perl -e 'open my $fh, ">", "src/a.test.ts";'`],
])('it warns on the Bash command %s with the Edit-tool message', async (command) => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, 'src'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command },
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: `skill-gate: this Bash command writes a gated path and runs anyway. Load the \`testing\` skill with the Skill tool before the next change. ${join(ctx.directory, 'src/a.test.ts')} is a gated path, so change it with the Edit, Write or MultiEdit tool, never through Bash. .claude/skill-gate.json lists the skills each path needs.`,
    },
  });
});

test.each([
  ["sed -n '1,20p' src/a.test.ts"],
  ['cat src/a.test.ts'],
  ['grep -n oldName src/a.test.ts'],
  ["sed -i 's/oldName/newName/' src/a.ts"],
  ["echo 'draft' > notes.txt"],
  ['cp src/a.test.ts drafts/a.test.ts.bak'],
  ["echo 'unclosed > src/a.test.ts"],
])('it lets the Bash command %s go ahead in silence', async (command) => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it warns on a Bash write to a gated path after the session loads the skills', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: "sed -i 's/oldName/newName/' src/a.test.ts" },
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: `skill-gate: this Bash command writes a gated path and runs anyway. ${join(ctx.directory, 'src/a.test.ts')} is a gated path, so change it with the Edit, Write or MultiEdit tool, never through Bash. .claude/skill-gate.json lists the skills each path needs.`,
    },
  });
});

test('it warns on a Bash copy into a directory when the copied file name is gated', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, 'src'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'cp drafts/b.test.ts src' },
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: `skill-gate: this Bash command writes a gated path and runs anyway. Load the \`testing\` skill with the Skill tool before the next change. ${join(ctx.directory, 'src/b.test.ts')} is a gated path, so change it with the Edit, Write or MultiEdit tool, never through Bash. .claude/skill-gate.json lists the skills each path needs.`,
    },
  });
});

test('it lets a Bash write to a gated path go ahead in a repo without a rules file', async () => {
  const ctx = await setupTest();

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: "sed -i 's/oldName/newName/' src/a.test.ts" },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it lets a Bash write to a gated path go ahead when the rules file is not JSON', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skill-gate.json'), '{ "gates": [');

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: "sed -i 's/oldName/newName/' src/a.test.ts" },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it warns on a Bash command that writes paths under two gates and names every skill', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(ctx.directory, '.claude/skills/docs-writing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');
  await writeFile(join(ctx.directory, '.claude/skills/docs-writing/SKILL.md'), '# Docs writing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [
        { match: '**/*.test.ts', skills: ['testing'] },
        { match: '**/*.md', skills: ['docs-writing'] },
      ],
    }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: "printf 'draft' | tee src/a.test.ts README.md" },
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: `skill-gate: this Bash command writes a gated path and runs anyway. Load the \`testing\` and \`docs-writing\` skills with the Skill tool before the next change. ${join(ctx.directory, 'src/a.test.ts')}, ${join(ctx.directory, 'README.md')} are gated paths, so change them with the Edit, Write or MultiEdit tool, never through Bash. .claude/skill-gate.json lists the skills each path needs.`,
    },
  });
});

test('it lets a Bash write to a gated file name outside the project go ahead', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'repo/.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, 'repo/.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, 'repo/.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: join(ctx.directory, 'repo') },
    input: JSON.stringify({
      cwd: join(ctx.directory, 'repo'),
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: `echo 'draft' > ${join(ctx.directory, 'other/a.test.ts')}` },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it warns on a Bash write to a gated path after a compaction and says to load the skills again', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"system","subtype":"compact_boundary","content":"Conversation compacted","compactMetadata":{"trigger":"manual"}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: "sed -i 's/oldName/newName/' src/a.test.ts" },
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: `skill-gate: this Bash command writes a gated path and runs anyway. Load the \`testing\` skill again with the Skill tool before the next change. This session was compacted, and a skill loaded before the compaction no longer counts. ${join(ctx.directory, 'src/a.test.ts')} is a gated path, so change it with the Edit, Write or MultiEdit tool, never through Bash. .claude/skill-gate.json lists the skills each path needs.`,
    },
  });
});

test('it blocks after a Bash command changes a gated file before the session loads its skills', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it blocks after a Bash command adds a gated symlink that points nowhere', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await symlink('absent.ts', join(project, 'src/a.test.ts'));

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it warns after a Bash command when git cannot read the index afterwards', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, '.git/index'), 'not an index');

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    systemMessage: expect.stringMatching(
      /^skill-gate: git failed, so the gate could not check what this Bash command changed: .*index/u,
    ),
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: expect.stringMatching(
        /^skill-gate: git failed, so the gate could not check what this Bash command changed: .*index/u,
      ),
    },
  });
});

test('it warns after a Bash command when git could not read the index before it', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, '.git/index'), 'not an index');

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    systemMessage: expect.stringMatching(
      /^skill-gate: git failed, so the gate could not check what this Bash command changed: .*index/u,
    ),
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: expect.stringMatching(
        /^skill-gate: git failed, so the gate could not check what this Bash command changed: .*index/u,
      ),
    },
  });
});

test('it blocks after a Bash change by a subagent when only the main session loaded the skills', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await mkdir(join(ctx.directory, 'session/subagents'), { recursive: true });

  await writeFile(
    join(ctx.directory, 'session.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  await writeFile(join(ctx.directory, 'session/subagents/agent-a7.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
      agent_id: 'a7',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
      agent_id: 'a7',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it lets a Bash change to a gated file through once the session loads its skills', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'session.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it lets a Bash command through when a gated file was dirty before and the command left it alone', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds down', () => {});\n");

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'notes.txt'), 'draft\n');

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it stays silent after a Bash command whose PreToolUse call left no record', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds down', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it blocks after a Bash command rewrites a gated file that was dirty before', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds down', () => {});\n");

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it lets a Bash change to a file no gate matches through', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.ts'), 'export const rate = 2;\n');

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it blocks after a Bash change that follows a compaction and says to load the skills again', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'session.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"system","subtype":"compact_boundary","content":"Conversation compacted","compactMetadata":{"trigger":"manual"}}',
    ].join('\n'),
  );

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill again with the Skill tool, then review what the command changed against it and fix what breaks a rule. This session was compacted, and a skill loaded before the compaction no longer counts. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it lets a Bash change after a compaction through once the session loads the skills again', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(
    join(ctx.directory, 'session.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: testing"}]}}',
      '{"type":"system","subtype":"compact_boundary","content":"Conversation compacted","compactMetadata":{"trigger":"manual"}}',
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_2","name":"Skill","input":{"skill":"testing"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_2","content":"Launching skill: testing"}]}}',
    ].join('\n'),
  );

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it lets a Bash commit of a gated file that was dirty before through', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds down', () => {});\n");

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await $`git add -A && git commit --quiet -m wip`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it blocks after a Bash command changes a clean gated file and commits it', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds down', () => {});\n");

  await $`git add -A && git commit --quiet -m wip`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  await $`git add -A && git commit --quiet -m wip`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it lets a Bash command through when it changes only the mode of a clean gated file', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds down', () => {});\n");

  await $`git add -A && git commit --quiet -m wip`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await chmod(join(project, 'src/a.test.ts'), 0o755);

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it blocks after a Bash command adds a gated file in the first commit', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  await $`git add -A && git commit --quiet -m wip`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it gives the reason as context after a failed Bash command changes a gated file', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUseFailure',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: 'PostToolUseFailure',
      additionalContext: `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.`,
    },
  });
});

test('it blocks after a Bash change when the session environment sets GIT_EDITOR', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project, GIT_EDITOR: 'true' },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  await writeFile(join(project, 'src/a.test.ts'), "test('it rounds up', () => {});\n");

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project, GIT_EDITOR: 'true' },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill with the Skill tool, then review what the command changed against it and fix what breaks a rule. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it removes the record of the dirty files once the Bash command is checked', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  await writeFile(join(ctx.directory, 'session.jsonl'), '');

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      cwd: project,
      transcript_path: join(ctx.directory, 'session.jsonl'),
      tool_name: 'Bash',
      tool_input: { command: 'node scripts/stamp.mjs' },
      tool_use_id: 'toolu_bash_1',
    }),
  });

  const records = await readdir(join(ctx.directory, 'session/skill-gate'));

  expect(records).toStrictEqual([]);
});

test('it denies a gated tool call and names the reference the session has not read', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/ticket-review/references'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/ticket-review/SKILL.md'), '# Review\n');

  await writeFile(
    join(ctx.directory, '.claude/skills/ticket-review/references/follow-ups.md'),
    '# Follow-ups\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [
        {
          tool: 'mcp__linear-server__save_issue',
          skills: ['ticket-review'],
          references: ['ticket-review/references/follow-ups.md'],
        },
      ],
    }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"ticket-review"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: ticket-review"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__linear-server__save_issue',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { title: 'Rotate the staging keys' },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    'Before calling mcp__linear-server__save_issue, read .claude/skills/ticket-review/references/follow-ups.md with the Read tool, then retry the call. .claude/skill-gate.json lists the skills and references each tool needs.\n',
  );
});

test('it allows a gated tool call once the session reads the reference', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/ticket-review/references'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skills/ticket-review/references/follow-ups.md'),
    '# Follow-ups\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [
        {
          tool: 'mcp__linear-server__save_issue',
          references: ['ticket-review/references/follow-ups.md'],
        },
      ],
    }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      `{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Read","input":{"file_path":${JSON.stringify(join(ctx.directory, '.claude/skills/ticket-review/references/follow-ups.md'))}}}]}}`,
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"# Follow-ups"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__linear-server__save_issue',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { title: 'Rotate the staging keys' },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it denies a gated tool call again after a compaction voids the read', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/ticket-review/references'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skills/ticket-review/references/follow-ups.md'),
    '# Follow-ups\n',
  );

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [
        {
          tool: 'mcp__linear-server__save_issue',
          references: ['ticket-review/references/follow-ups.md'],
        },
      ],
    }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      `{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Read","input":{"file_path":${JSON.stringify(join(ctx.directory, '.claude/skills/ticket-review/references/follow-ups.md'))}}}]}}`,
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"# Follow-ups"}]}}',
      '{"type":"system","subtype":"compact_boundary","content":"Conversation compacted"}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__linear-server__save_issue',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { title: 'Rotate the staging keys' },
    }),
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    'Before calling mcp__linear-server__save_issue, read .claude/skills/ticket-review/references/follow-ups.md again with the Read tool, then retry the call. This session was compacted, and a skill or reference loaded before the compaction no longer counts. .claude/skill-gate.json lists the skills and references each tool needs.\n',
  );
});

test('it stays silent on a tool call that no tool gate names', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [{ tool: 'mcp__linear-server__save_issue', skills: ['ticket-review'] }],
    }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__linear-server__get_issue',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { id: 'ENG-12' },
    }),
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it warns on an edit and denies nothing when the rules file holds a key it does not know', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [], commands: [{ command: 'git push', skills: ['ci-design'] }] }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'Edit',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.directory, 'src/a.ts') },
    }),
  });

  const warning =
    'skill-gate: .claude/skill-gate.json holds the key `commands`, which this version of @zgeoff/skill-gate does not know. The gate skips the key and keeps the rest of the rules; update the package or remove the key.';

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    systemMessage: warning,
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: warning },
  });
});

test('it warns on a gated tool call and denies nothing for a key it does not know inside the gate', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skills/ticket-review'), { recursive: true });
  await writeFile(join(ctx.directory, '.claude/skills/ticket-review/SKILL.md'), '# Review\n');

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [
        { tool: 'mcp__linear-server__save_issue', skills: ['ticket-review'], when: 'always' },
      ],
    }),
  );

  await writeFile(
    join(ctx.directory, 'transcript.jsonl'),
    [
      '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"ticket-review"}}]}}',
      '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"Launching skill: ticket-review"}]}}',
    ].join('\n'),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__linear-server__save_issue',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { title: 'Rotate the staging keys' },
    }),
  });

  const warning =
    'skill-gate: .claude/skill-gate.json holds the key `tools[0].when`, which this version of @zgeoff/skill-gate does not know. The gate skips the key and keeps the rest of the rules; update the package or remove the key.';

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    systemMessage: warning,
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: warning },
  });
});

test('it warns and allows a gated tool call when its references value is a string', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });

  await writeFile(
    join(ctx.directory, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [
        {
          tool: 'mcp__linear-server__save_issue',
          references: 'ticket-review/references/follow-ups.md',
        },
      ],
    }),
  );

  const result = spawnSync('bun', ctx.hookArgs, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'], CLAUDE_PROJECT_DIR: ctx.directory },
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: 'mcp__linear-server__save_issue',
      cwd: ctx.directory,
      transcript_path: join(ctx.directory, 'transcript.jsonl'),
      tool_input: { title: 'Rotate the staging keys' },
    }),
  });

  const warning =
    'skill-gate: .claude/skill-gate.json tool gate "mcp__linear-server__save_issue" needs `skills` and `references` arrays of non-empty strings.';

  expect(result.status).toBe(0);

  expect(JSON.parse(result.stdout)).toStrictEqual({
    systemMessage: warning,
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: warning },
  });
});

test('it denies an apply_patch edit of a gated file until a cat loads the skill', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const gatedPatch = ctx.patch('*** Update File: src/a.test.ts', '@@', '-old', '+new');
  const denied = ctx.runHook(gatedPatch);

  expect(denied.status).toBe(2);
  expect(denied.stdout).toBe('');

  expect(denied.stderr).toBe(
    `This patch changes a gated path before the session loaded the skills it needs: ${join(ctx.project, 'src/a.test.ts')} needs the \`testing\` skill. Load each missing skill by reading its SKILL.md with cat, for example \`cat .agents/skills/<name>/SKILL.md\`, then retry the patch. Change a gated path only with apply_patch, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );

  const read = ctx.runHook(ctx.bash('PostToolUse', 'cat .agents/skills/testing/SKILL.md'));

  expect(read.status).toBe(0);
  expect(read.stdout).toBe('');

  const allowed = ctx.runHook(gatedPatch);

  expect(allowed.status).toBe(0);
  expect(allowed.stdout).toBe('');
});

test('it counts a skill read by sed -n from a subfolder with a relative path', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook({
    ...ctx.bash('PostToolUse', 'sed -n 1,40p ../.claude/skills/testing/SKILL.md'),
    cwd: join(ctx.project, 'src'),
  });

  const result = ctx.runHook(ctx.patch('*** Add File: src/b.test.ts', '+test'));

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it does not count a read by a command that is not a reader', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook(ctx.bash('PostToolUse', 'sed -i s/a/b/ .agents/skills/testing/SKILL.md'));
  ctx.runHook(ctx.bash('PostToolUse', 'cat .agents/skills/missing/SKILL.md'));

  const result = ctx.runHook(ctx.patch('*** Add File: src/b.test.ts', '+test'));

  expect(result.status).toBe(2);
});

test('it allows an edit once the prompt names the skill as $testing', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const prompt = ctx.runHook({
    hook_event_name: 'UserPromptSubmit',
    prompt: 'Use $testing and $nothing-here to cover the rounding.',
  });

  expect(prompt.status).toBe(0);
  expect(prompt.stdout).toBe('');

  const result = ctx.runHook(ctx.patch('*** Update File: src/a.test.ts', '@@', '-old', '+new'));

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it denies an edit again after a compaction voids the loaded skill', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook({ hook_event_name: 'UserPromptSubmit', prompt: 'Use $testing.' });

  const compact = ctx.runHook({ hook_event_name: 'PostCompact', trigger: 'auto' });

  expect(compact.status).toBe(0);

  const result = ctx.runHook(ctx.patch('*** Update File: src/a.test.ts', '@@', '-old', '+new'));

  expect(result.status).toBe(2);
  expect(result.stderr).toInclude('Load each missing skill again by reading');
  expect(result.stderr).toInclude('This session was compacted');
});

test('it gates the destination of a Move to header', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const result = ctx.runHook(
    ctx.patch('*** Update File: src/old.ts', '*** Move to: src/new.test.ts', '@@', '-a', '+b'),
  );

  expect(result.status).toBe(2);

  expect(result.stderr).toInclude(
    `${join(ctx.project, 'src/new.test.ts')} needs the \`testing\` skill`,
  );
});

test('it names every gated path in a patch that changes several', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  await writeFile(
    join(ctx.project, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [
        { match: '**/*.test.ts', skills: ['testing'] },
        { match: '**/*.md', skills: ['testing'] },
      ],
    }),
  );

  const result = ctx.runHook(
    ctx.patch(
      '*** Add File: src/a.test.ts',
      '+x',
      '*** Delete File: notes.md',
      '*** Add File: src/b.ts',
      '+y',
    ),
  );

  expect(result.status).toBe(2);

  const output = result.stderr;

  expect(output).toContain(`${join(ctx.project, 'src/a.test.ts')} needs the \`testing\` skill`);
  expect(output).toContain(`${join(ctx.project, 'notes.md')} needs the \`testing\` skill`);
  expect(output).not.toContain('src/b.ts');
});

test('it allows a patch to a file outside the project', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const result = ctx.runHook(ctx.patch('*** Add File: /tmp/elsewhere/a.test.ts', '+x'));

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it blocks after a Bash command writes a gated file before the session loads the skill', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook(ctx.bash('PreToolUse', 'node scripts/stamp.mjs'));

  await writeFile(join(ctx.project, 'src/a.test.ts'), "test('it rounds', () => {});\n");

  const result = ctx.runHook(ctx.bash('PostToolUse', 'node scripts/stamp.mjs'));

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: this Bash command changed the gated path ${join(ctx.project, 'src/a.test.ts')} before the session loaded the skills it needs. Load the \`testing\` skill by reading its SKILL.md with cat, for example \`cat .agents/skills/<name>/SKILL.md\`, then review what the command changed against it and fix what breaks a rule. Change a gated path only with apply_patch, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it lets a Bash change through once a cat loaded the skill', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook(ctx.bash('PostToolUse', 'cat .agents/skills/testing/SKILL.md', 'call-0'));
  ctx.runHook(ctx.bash('PreToolUse', 'node scripts/stamp.mjs'));

  await writeFile(join(ctx.project, 'src/a.test.ts'), "test('it rounds', () => {});\n");

  const result = ctx.runHook(ctx.bash('PostToolUse', 'node scripts/stamp.mjs'));

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it ignores a snapshot that an earlier command left because no PostToolUse event followed', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook(ctx.bash('PreToolUse', 'sleep 100', 'call-interrupted'));
  ctx.runHook(ctx.bash('PreToolUse', 'echo hello', 'call-2'));

  const result = ctx.runHook(ctx.bash('PostToolUse', 'echo hello', 'call-2'));

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it finds the project from the git top level when CLAUDE_PROJECT_DIR is unset', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const sessionID = `no-rollout-${Date.now()}`;

  onTestFinished(() =>
    rm(join(tmpdir(), 'skill-gate', sessionID), { recursive: true, force: true }),
  );

  const patchEvent = {
    ...ctx.patch('*** Update File: a.test.ts', '@@', '-old', '+new'),
    cwd: join(ctx.project, 'src'),
    session_id: sessionID,
    transcript_path: null,
  };

  const denied = ctx.runHook(patchEvent, {});

  expect(denied.status).toBe(2);

  expect(denied.stderr).toInclude(
    `${join(ctx.project, 'src/a.test.ts')} needs the \`testing\` skill`,
  );

  ctx.runHook(
    {
      ...ctx.bash('PostToolUse', 'cat ../.agents/skills/testing/SKILL.md'),
      cwd: join(ctx.project, 'src'),
      session_id: sessionID,
      transcript_path: null,
    },
    {},
  );

  const allowed = ctx.runHook(patchEvent, {});

  expect(allowed.status).toBe(0);
  expect(allowed.stdout).toBe('');
});

test('it denies a gated MCP tool call until the skill loads and a reference is read', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  await mkdir(join(ctx.project, '.agents/skills/testing/references'), { recursive: true });

  await writeFile(
    join(ctx.project, '.agents/skills/testing/references/rounding.md'),
    '# Rounding\n',
  );

  await writeFile(
    join(ctx.project, '.claude/skill-gate.json'),
    JSON.stringify({
      gates: [],
      tools: [
        {
          tool: 'mcp__tracker__update_ticket',
          skills: ['testing'],
          references: ['testing/references/rounding.md'],
        },
      ],
    }),
  );

  const call = {
    hook_event_name: 'PreToolUse',
    tool_name: 'mcp__tracker__update_ticket',
    tool_use_id: 'call-9',
    tool_input: { title: 'Rotate the keys' },
  };

  const denied = ctx.runHook(call);

  expect(denied.status).toBe(2);
  expect(denied.stderr).toInclude('load the `testing` skill by reading its SKILL.md with cat');

  ctx.runHook(
    ctx.bash(
      'PostToolUse',
      'cat .agents/skills/testing/SKILL.md ; head -50 .agents/skills/testing/references/rounding.md',
    ),
  );

  const allowed = ctx.runHook(call);

  expect(allowed.status).toBe(0);
  expect(allowed.stdout).toBe('');
});

test('it does not count a skill read that a failing guard keeps from running', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook(ctx.bash('PostToolUse', 'false && cat .agents/skills/testing/SKILL.md'));
  ctx.runHook(ctx.bash('PostToolUse', 'test -f nothing || cat .agents/skills/testing/SKILL.md'));

  const result = ctx.runHook(ctx.patch('*** Add File: src/b.test.ts', '+test'));

  expect(result.status).toBe(2);
});

test('it counts a skill read that follows a directory change', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  ctx.runHook(ctx.bash('PostToolUse', 'cd . && cat .agents/skills/testing/SKILL.md'));

  const result = ctx.runHook(ctx.patch('*** Add File: src/b.test.ts', '+test'));

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});

test('it denies an edit when a folder replaces the committed rules file, and names the git repair that brings the gate back', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skills/testing'), { recursive: true });
  await writeFile(join(project, '.claude/skills/testing/SKILL.md'), '# Testing\n');

  await writeFile(
    join(project, '.claude/skill-gate.json'),
    JSON.stringify({ gates: [{ match: 'src/**', skills: ['testing'] }] }),
  );

  await $`git init --quiet && git add -A && git commit --quiet -m rules`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  await rm(join(project, '.claude/skill-gate.json'));
  await mkdir(join(project, '.claude/skill-gate.json'));

  const edit = {
    tool_name: 'Edit',
    tool_input: { file_path: join(project, 'src/sample.ts') },
  };

  const denied = ctx.runHook(project, edit);
  const repair = denied.stderr.trim().split('\n').at(-1) ?? '';

  await $`sh -c ${repair}`.cwd(project).env({ PATH: process.env['PATH'] });

  const repaired = ctx.runHook(project, edit);

  expect(denied.status).toBe(2);
  expect(denied.stdout).toBe('');

  expect(denied.stderr).toBe(
    `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this edit to ${join(project, 'src/sample.ts')}. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nmv .claude/skill-gate.json .claude/skill-gate.json.broken && git checkout -- .claude/skill-gate.json\n`,
  );

  expect(repaired.status).toBe(2);

  expect(repaired.stderr).toBe(
    `Load the \`testing\` skill with the Skill tool before editing ${join(project, 'src/sample.ts')}, then retry the edit. Change a gated path only with Edit, Write or MultiEdit, never through Bash. .claude/skill-gate.json lists the skills each path needs.\n`,
  );
});

test('it denies an edit when a folder sits at a rules path git does not track, and gives the repair in plain words', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skill-gate.json'), { recursive: true });

  await $`git init --quiet`.cwd(project).env({ PATH: process.env['PATH'] });

  const result = ctx.runHook(project, {
    tool_name: 'Edit',
    tool_input: { file_path: join(project, 'src/sample.ts') },
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this edit to ${join(project, 'src/sample.ts')}. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nMove whatever is at .claude/skill-gate.json aside and put the repo's rules file back in its place. Removing the path without putting the file back turns the gate off.\n`,
  );
});

test.each([['ls'], ['ext=ts; printf x > src/sample.$ext']])(
  'it denies the Bash command %s when a folder sits at the rules path',
  async (command) => {
    const ctx = await setupTest();

    await mkdir(join(ctx.directory, '.claude/skill-gate.json'), { recursive: true });

    const result = ctx.runHook(ctx.directory, {
      tool_name: 'Bash',
      tool_input: { command },
      tool_use_id: 'toolu_bash_1',
    });

    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');

    expect(result.stderr).toBe(
      `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this Bash command. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nMove whatever is at .claude/skill-gate.json aside and put the repo's rules file back in its place. Removing the path without putting the file back turns the gate off.\n`,
    );
  },
);

test('it denies a call to a tool the hook matcher names when a folder sits at the rules path', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skill-gate.json'), { recursive: true });

  const result = ctx.runHook(ctx.directory, {
    tool_name: 'mcp__linear-server__save_issue',
    tool_input: { title: 'Rotate the staging keys' },
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    "skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this call to mcp__linear-server__save_issue. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nMove whatever is at .claude/skill-gate.json aside and put the repo's rules file back in its place. Removing the path without putting the file back turns the gate off.\n",
  );
});

test('it stays silent after a Bash command when a folder sits at the rules path', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/skill-gate.json'), { recursive: true });

  const result = ctx.runHook(ctx.directory, {
    hook_event_name: 'PostToolUse',
    tool_name: 'Bash',
    tool_input: { command: 'ls' },
    tool_use_id: 'toolu_bash_1',
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
  expect(result.stderr).toBe('');
});

test('it denies an edit as for a folder when the rules path is a symlink to a folder', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude/rules'), { recursive: true });
  await symlink('rules', join(ctx.directory, '.claude/skill-gate.json'));

  const result = ctx.runHook(ctx.directory, {
    tool_name: 'Edit',
    tool_input: { file_path: join(ctx.directory, 'src/sample.ts') },
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this edit to ${join(ctx.directory, 'src/sample.ts')}. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nMove whatever is at .claude/skill-gate.json aside and put the repo's rules file back in its place. Removing the path without putting the file back turns the gate off.\n`,
  );
});

// Root reads a mode 000 file, so the read fails only for another user.
test.skipIf(process.getuid?.() === 0)(
  'it denies an edit and names chmod when the rules file cannot be read',
  async () => {
    const ctx = await setupTest();

    await mkdir(join(ctx.directory, '.claude'), { recursive: true });

    await writeFile(
      join(ctx.directory, '.claude/skill-gate.json'),
      JSON.stringify({ gates: [{ match: 'src/**', skills: ['testing'] }] }),
    );

    await chmod(join(ctx.directory, '.claude/skill-gate.json'), 0o000);

    const result = ctx.runHook(ctx.directory, {
      tool_name: 'Edit',
      tool_input: { file_path: join(ctx.directory, 'src/sample.ts') },
    });

    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');

    expect(result.stderr).toBe(
      `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (EACCES: permission denied), so it blocks this edit to ${join(ctx.directory, 'src/sample.ts')}. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nchmod u+r .claude/skill-gate.json\n`,
    );
  },
);

test('it allows an edit when the rules path is a symlink that points nowhere', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, '.claude'), { recursive: true });
  await symlink('rules.json', join(ctx.directory, '.claude/skill-gate.json'));

  const result = ctx.runHook(ctx.directory, {
    tool_name: 'Edit',
    tool_input: { file_path: join(ctx.directory, 'src/sample.ts') },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
  expect(result.stderr).toBe('');
});

test('it allows an edit outside the project when a folder sits at the rules path', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/skill-gate.json'), { recursive: true });

  const result = ctx.runHook(project, {
    tool_name: 'Edit',
    tool_input: { file_path: join(ctx.directory, 'scratch/sample.ts') },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
  expect(result.stderr).toBe('');
});

test('it denies an apply_patch edit when a folder sits at the rules path', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  await rm(join(ctx.project, '.claude/skill-gate.json'));
  await mkdir(join(ctx.project, '.claude/skill-gate.json'));

  const result = ctx.runHook(ctx.patch('*** Add File: src/sample.ts', '+export const rate = 1;'));

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this edit to ${join(ctx.project, 'src/sample.ts')}. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nMove whatever is at .claude/skill-gate.json aside and put the repo's rules file back in its place. Removing the path without putting the file back turns the gate off.\n`,
  );
});

test('it voids the loaded skills on a compaction while a folder sits at the rules path', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const rulesPath = join(ctx.project, '.claude/skill-gate.json');

  ctx.runHook({ hook_event_name: 'UserPromptSubmit', prompt: 'Use $testing.' });

  await rm(rulesPath);
  await mkdir(rulesPath);

  const compact = ctx.runHook({ hook_event_name: 'PostCompact', trigger: 'auto' });

  await rm(rulesPath, { recursive: true });

  await writeFile(
    rulesPath,
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = ctx.runHook(ctx.patch('*** Update File: src/a.test.ts', '@@', '-old', '+new'));

  expect(compact.status).toBe(0);
  expect(compact.stdout).toBe('');
  expect(result.status).toBe(2);
  expect(result.stderr).toInclude('This session was compacted');
});

test('it gives the repair in plain words when git tracks the rules path as a symlink to a folder', async () => {
  const ctx = await setupTest();

  const project = join(ctx.directory, 'project');

  await mkdir(join(project, '.claude/rules'), { recursive: true });
  await writeFile(join(project, '.claude/rules/README.md'), '# Rules\n');
  await symlink('rules', join(project, '.claude/skill-gate.json'));

  await $`git init --quiet && git add -A && git commit --quiet -m rules`.cwd(project).env({
    PATH: process.env['PATH'],
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
  });

  const result = ctx.runHook(project, {
    tool_name: 'Edit',
    tool_input: { file_path: join(project, 'src/sample.ts') },
  });

  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');

  expect(result.stderr).toBe(
    `skill-gate: .claude/skill-gate.json exists but the gate cannot read it as a file (it is a folder), so it blocks this edit to ${join(project, 'src/sample.ts')}. Until the file reads again, the gate treats every path and tool as gated. You cannot repair it from here: ask the user to run this from the repo root, then retry:\nMove whatever is at .claude/skill-gate.json aside and put the repo's rules file back in its place. Removing the path without putting the file back turns the gate off.\n`,
  );
});

test('it counts a skill the prompt names while a folder sits at the rules path', async () => {
  const base = await setupTest();
  const ctx = await base.prepareCodexProject();

  const rulesPath = join(ctx.project, '.claude/skill-gate.json');

  await rm(rulesPath);
  await mkdir(rulesPath);

  const prompt = ctx.runHook({ hook_event_name: 'UserPromptSubmit', prompt: 'Use $testing.' });

  await rm(rulesPath, { recursive: true });

  await writeFile(
    rulesPath,
    JSON.stringify({ gates: [{ match: '**/*.test.ts', skills: ['testing'] }] }),
  );

  const result = ctx.runHook(ctx.patch('*** Update File: src/a.test.ts', '@@', '-old', '+new'));

  expect(prompt.status).toBe(0);
  expect(prompt.stdout).toBe('');
  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
});
