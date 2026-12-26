import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';
import { readRepoContext } from './read-repo-context.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'repo-context-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it takes the project from CLAUDE_PROJECT_DIR and the home folder from HOME', async () => {
  const result = await readRepoContext({
    harness: 'claude-code',
    payload: { cwd: '/elsewhere' },
    env: { CLAUDE_PROJECT_DIR: '/work/project', HOME: '/home/dev' },
  });

  expect(result).toStrictEqual({
    harness: 'claude-code',
    projectDir: '/work/project',
    homeDir: '/home/dev',
  });
});

test('it leaves the home folder null when HOME is unset', async () => {
  const result = await readRepoContext({
    harness: 'codex',
    payload: null,
    env: { CLAUDE_PROJECT_DIR: '/work/project' },
  });

  expect(result).toStrictEqual({ harness: 'codex', projectDir: '/work/project', homeDir: null });
});

test('it takes the git top level of the payload cwd when CLAUDE_PROJECT_DIR is unset', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'src'));

  await $`git init --quiet`.cwd(ctx.directory).env({ PATH: process.env['PATH'] });

  const result = await readRepoContext({
    harness: 'codex',
    payload: { cwd: join(ctx.directory, 'src') },
    env: {},
  });

  const topLevel = await $`realpath ${ctx.directory}`.text();

  expect(result.projectDir).toBe(topLevel.trim());
});

test('it takes the payload cwd when it sits outside a git repo and CLAUDE_PROJECT_DIR is empty', async () => {
  const ctx = await setupTest();

  const result = await readRepoContext({
    harness: 'claude-code',
    payload: { cwd: ctx.directory },
    env: { CLAUDE_PROJECT_DIR: '' },
  });

  expect(result.projectDir).toBe(ctx.directory);
});

test.each([
  ['codex', ''],
  ['codex', 'relative'],
  ['claude-code', '/cloud'],
] as const)(
  'it skips user folders for %s with empty HOME and CODEX_HOME "%s"',
  async (harness, home) => {
    const result = await readRepoContext({
      harness,
      payload: null,
      env: { CLAUDE_PROJECT_DIR: '/repo', HOME: '', CODEX_HOME: home },
    });

    expect(result).toStrictEqual({ harness, projectDir: '/repo', homeDir: null });
  },
);
