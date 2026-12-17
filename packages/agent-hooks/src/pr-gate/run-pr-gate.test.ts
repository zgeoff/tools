import { expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import type { Harness } from '../harness.ts';
import { readRepoContext } from '../read-repo-context.ts';
import { writeChexManifest } from '../test-utils/write-chex-manifest.ts';
import { runPrGate } from './run-pr-gate.ts';

// A repo whose origin is on GitHub. A test installs the chex it needs.
async function setupTest() {
  const root = createTempDir('run-pr-gate').path;
  const repo = join(root, 'repo');
  const env = readGitEnv(root);

  await runGit(root, env, ['init', '--quiet', '-b', 'main', repo]);
  await runGit(repo, env, ['remote', 'add', 'origin', 'https://github.com/owner/name.git']);

  const runPayload = async (payload: unknown, harness: Harness) => {
    const context = await readRepoContext({
      harness,
      payload,
      env: { CLAUDE_PROJECT_DIR: repo },
    });

    return runPrGate(payload, context);
  };

  const run = (command: string, options: { cwd?: string; harness?: Harness } = {}) =>
    runPayload(
      {
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        session_id: 'session',
        cwd: options.cwd ?? repo,
        transcript_path: join(root, 'transcript.jsonl'),
        tool_input: { command },
      },
      options.harness ?? 'claude-code',
    );

  return {
    root,
    repo,
    env,
    run,
    runPayload,
    withPr: JSON.stringify({ exports: { './pr': './src/pr/run-pr-command.ts' } }),
  };
}

test('it refuses a gh pr create and prints the chex command with the same arguments', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const result = await ctx.run("gh pr create --title 'feat: add x' --body-file /tmp/b.md");

  expect(result).toStrictEqual({
    kind: 'block',
    message: expect.stringMatching(
      /\n\nbun x @zgeoff\/chex pr create --title 'feat: add x' --body-file \/tmp\/b\.md$/u,
    ),
  });
});

test('it refuses the same command from a Codex session', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const result = await ctx.run('gh pr create --title x --body y', { harness: 'codex' });

  expect(result.kind).toBe('block');
});

test('it refuses a heredoc that writes the body file and then runs gh pr create', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const command =
    "cat > /tmp/b.md <<'EOF'\n## Description\n\nText.\nEOF\ngh pr create -t 'feat: x' -F /tmp/b.md";

  const result = await ctx.run(command);

  expect(result).toStrictEqual({
    kind: 'block',
    message: expect.stringMatching(
      /\nEOF\nbun x @zgeoff\/chex pr create -t 'feat: x' -F \/tmp\/b\.md$/u,
    ),
  });
});

test('it refuses a gh pr create that follows git push', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const result = await ctx.run('git push -u origin HEAD && gh pr create -t x -b y');

  expect(result.kind).toBe('block');
});

test('it checks the repo that a cd leads to, not the session folder', async () => {
  const ctx = await setupTest();

  const other = join(ctx.root, 'other');

  await mkdir(other);
  await runGit(other, ctx.env, ['init', '--quiet', '-b', 'main']);
  await writeChexManifest(other, ctx.withPr);

  const refused = await ctx.run(`cd ${other} && gh pr create -t x -b y`);
  const allowed = await ctx.run('gh pr create -t x -b y');

  expect({ refused: refused.kind, allowed: allowed.kind }).toStrictEqual({
    refused: 'block',
    allowed: 'allow',
  });
});

test('it refuses a gh pr edit that sets a body, and allows one that sets a label', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const body = await ctx.run('gh pr edit 12 --body-file f.md');
  const label = await ctx.run('gh pr edit 12 --add-label x');

  expect({ body: body.kind, label: label.kind }).toStrictEqual({ body: 'block', label: 'allow' });
});

test('it allows a gh pr edit for another repo, and refuses one for the origin', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const other = await ctx.run('gh pr edit 12 -R owner/repo --body-file f');
  const origin = await ctx.run('gh pr edit 12 -R owner/name --body-file f');

  expect({ other: other.kind, origin: origin.kind }).toStrictEqual({
    other: 'allow',
    origin: 'block',
  });
});

test.each([
  'echo "gh pr create --title x"',
  "cat <<'EOF'\ngh pr create --title x\nEOF",
  'git commit -m "then run gh pr create"',
  'bun x @zgeoff/chex pr create --title x --body y',
  'gh pr view 12',
  'cd "$WORKTREE" && gh pr create -t x -b y',
  'gh pr create --title "unclosed',
])('it allows %p', async (command) => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);

  const result = await ctx.run(command);

  expect(result).toStrictEqual({ kind: 'allow' });
});

test('it allows a gh pr create when the installed chex has no pr export', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, JSON.stringify({ exports: { './config': './src/c.ts' } }));

  const result = await ctx.run('gh pr create -t x -b y');

  expect(result).toStrictEqual({ kind: 'allow' });
});

test('it allows a gh pr create when the repo installs no chex', async () => {
  const ctx = await setupTest();
  const result = await ctx.run('gh pr create -t x -b y');

  expect(result).toStrictEqual({ kind: 'allow' });
});

test('it allows a gh pr create when the installed package.json cannot be read', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, '{ nope');

  const result = await ctx.run('gh pr create -t x -b y');

  expect(result).toStrictEqual({ kind: 'allow' });
});

test('it allows a payload that is no Bash call', async () => {
  const ctx = await setupTest();

  await writeChexManifest(ctx.repo, ctx.withPr);
  await writeFile(join(ctx.repo, 'a.ts'), '');

  const result = await ctx.runPayload(
    {
      hook_event_name: 'PreToolUse',
      tool_name: 'Edit',
      cwd: ctx.repo,
      transcript_path: join(ctx.root, 'transcript.jsonl'),
      tool_input: { file_path: join(ctx.repo, 'a.ts') },
    },
    'claude-code',
  );

  expect(result).toStrictEqual({ kind: 'allow' });
});
