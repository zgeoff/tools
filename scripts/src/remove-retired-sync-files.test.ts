import { expect, onTestFinished, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { createGitCommit, readGitEnv, runGit } from '@zgeoff/testing/git';
import { $ } from 'bun';

async function setupTest() {
  const directory = await mkdtemp(
    join(tmpdir(), readRunFolderPrefix('remove-retired-sync-files-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);
  const tools = join(directory, 'tools');
  const caller = join(directory, 'caller');

  await mkdir(tools);
  await mkdir(caller);
  await runGit(tools, env, ['init', '-q']);
  await runGit(caller, env, ['init', '-q']);

  const scriptPath = fileURLToPath(new URL('remove-retired-sync-files.sh', import.meta.url));

  return { directory, env, tools, caller, scriptPath };
}

test('it deletes a file an earlier manifest delivered and the current manifest drops', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/check.sh': 'echo check\n',
    'sync/demo/SKILL.md': '# Demo\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [
          { source: 'sync/demo/SKILL.md', target: '.claude/skills/demo/SKILL.md' },
          { source: 'sync/demo/check.sh', target: '.claude/skills/demo/scripts/check.sh' },
        ],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/demo/SKILL.md', target: '.claude/skills/demo/SKILL.md' }],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, {
    '.claude/skills/demo/SKILL.md': '# Demo\n',
    '.claude/skills/demo/scripts/check.sh': 'echo check\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} skill-demo`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.claude/skills/demo/scripts/check.sh\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/skills/demo/scripts/check.sh'))).toBeFalse();
  expect(existsSync(join(ctx.caller, '.claude/skills/demo/SKILL.md'))).toBeTrue();
});

test('it keeps a retired copy that reaches the file of a current target through a folder link', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/SKILL.md': '# Demo\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/demo/SKILL.md', target: '.claude/skills/demo/SKILL.md' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/demo/SKILL.md', target: '.agents/skills/demo/SKILL.md' }],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, { '.agents/skills/demo/SKILL.md': '# Demo\n' });
  await mkdir(join(ctx.caller, '.claude'));
  await symlink('../.agents/skills', join(ctx.caller, '.claude/skills'));

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} skill-demo`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({ exitCode: 0, stdout: '', stderr: '' });

  expect(existsSync(join(ctx.caller, '.agents/skills/demo/SKILL.md'))).toBeTrue();
});

test('it keeps a retired copy that a folder link reaches outside the working directory', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/note.md': '# Note\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'note-demo',
        files: [{ source: 'sync/demo/note.md', target: 'linked/note.md' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([{ name: 'other', files: [] }]),
  });

  const outside = join(ctx.directory, 'outside');

  await writeTreeFiles(outside, { 'note.md': '# Note\n' });
  await symlink('../outside', join(ctx.caller, 'linked'));

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} other`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({ exitCode: 0, stdout: '', stderr: '' });

  expect(existsSync(join(outside, 'note.md'))).toBeTrue();
});

test('it deletes a retired file that matches an older version of its source', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/check.sh': 'echo first\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/demo/check.sh', target: '.claude/skills/demo/scripts/check.sh' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/demo/check.sh': 'echo second\n' });
  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });
  await writeTreeFiles(ctx.caller, { '.claude/skills/demo/scripts/check.sh': 'echo first\n' });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.claude/skills/demo/scripts/check.sh\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/skills/demo/scripts/check.sh'))).toBeFalse();
});

test('it keeps a file the repo owns outside the synced paths', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/check.sh': 'echo check\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/demo/check.sh', target: '.claude/skills/demo/scripts/check.sh' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });

  await writeTreeFiles(ctx.caller, {
    '.claude/skills/demo/scripts/check.sh': 'echo check\n',
    'scripts/check.sh': 'echo check\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.claude/skills/demo/scripts/check.sh\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, 'scripts/check.sh'))).toBeTrue();
});

test('it keeps a file at a retired path whose content no source version matches', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/build.sh': 'echo shared\n',
    'sync/manifest.json': JSON.stringify([
      { name: 'build', files: [{ source: 'sync/build.sh', target: 'scripts/build.sh' }] },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });
  await writeTreeFiles(ctx.caller, { 'scripts/build.sh': 'echo own\n' });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, 'scripts/build.sh'))).toBeTrue();
});

test('it keeps a retired file whose entry is still in the manifest and did not sync', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/run.ts': 'export {};\n',
    'sync/demo/helper.ts': 'export {};\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'hook-demo',
        files: [
          { source: 'sync/demo/run.ts', target: '.claude/hooks/demo/run.ts' },
          { source: 'sync/demo/helper.ts', target: '.claude/hooks/demo/helper.ts' },
        ],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'hook-demo',
        files: [{ source: 'sync/demo/run.ts', target: '.claude/hooks/demo/run.ts' }],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, {
    '.claude/hooks/demo/run.ts': 'export {};\n',
    '.claude/hooks/demo/helper.ts': 'export {};\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} socket`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/hooks/demo/helper.ts'))).toBeTrue();
});

test('it keeps a retired file whose entry the skip list names', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/build.sh': 'echo shared\n',
    'sync/manifest.json': JSON.stringify([
      { name: 'build', files: [{ source: 'sync/build.sh', target: 'scripts/build.sh' }] },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });
  await writeTreeFiles(ctx.caller, { 'scripts/build.sh': 'echo shared\n' });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''} ${'socket, build'}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, 'scripts/build.sh'))).toBeTrue();
});

test('it fails on a shallow checkout of tools', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });
  await createGitCommit(ctx.tools, ctx.env, { 'sync/README.md': '# Sync\n' });

  const shallow = join(ctx.directory, 'shallow');

  await runGit(ctx.directory, ctx.env, [
    'clone',
    '-q',
    '--depth',
    '1',
    `file://${ctx.tools}`,
    shallow,
  ]);

  const result = await $`bash ${ctx.scriptPath} ${shallow} ${''}`.cwd(ctx.caller).nothrow().quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: `remove-retired-sync-files: ${shallow} is a shallow clone, so it lacks the history the cleanup reads\n`,
  });
});

test('it deletes a retired workflow whose calls the sync pinned to a commit', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/workflow-callers/lint.yml':
      'jobs:\n  lint:\n    uses: zgeoff/tools/.github/workflows/lint.yml@main\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'workflow-lint',
        files: [{ source: 'sync/workflow-callers/lint.yml', target: '.github/workflows/lint.yml' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });

  await writeTreeFiles(ctx.caller, {
    '.github/workflows/lint.yml':
      'jobs:\n  lint:\n    uses: zgeoff/tools/.github/workflows/lint.yml@0123456789abcdef0123456789abcdef01234567 # main\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.github/workflows/lint.yml\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.github/workflows/lint.yml'))).toBeFalse();
});

test('it deletes a retired Markdown copy that lost a block the repo was excepted from', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/skills/demo/SKILL.md':
      '# Demo\n\n<!-- repo-sync needs ./go.md -->\n\nRead [Go](./go.md).\n\n<!-- repo-sync end -->\n\nThe end.\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/skills/demo/SKILL.md', target: '.claude/skills/demo/SKILL.md' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });
  await writeTreeFiles(ctx.caller, { '.claude/skills/demo/SKILL.md': '# Demo\n\nThe end.\n' });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.claude/skills/demo/SKILL.md\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/skills/demo/SKILL.md'))).toBeFalse();
});

test('it keeps a retired Markdown copy whose edit sits inside a kept block', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/skills/demo/SKILL.md':
      '# Demo\n\n<!-- repo-sync needs ./go.md -->\n\nRead [Go](./go.md).\n\n<!-- repo-sync end -->\n\nThe end.\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-demo',
        files: [{ source: 'sync/skills/demo/SKILL.md', target: '.claude/skills/demo/SKILL.md' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });

  await writeTreeFiles(ctx.caller, {
    '.claude/skills/demo/SKILL.md':
      '# Demo\n\n<!-- repo-sync needs ./go.md -->\n\nRead [Go](./go.md) before the repo notes.\n\n<!-- repo-sync end -->\n\nThe end.\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/skills/demo/SKILL.md'))).toBeTrue();
});

test('it deletes the edited old copy of a renamed file across the skipped tags', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'pre-push-demo',
        files: [{ source: 'sync/demo/list-files.ts', target: 'scripts/list-files.ts' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\n',
  });

  await rm(join(ctx.tools, 'sync/demo/list-files.ts'));

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/read-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\nconst sixth = 6;\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'pre-push-demo',
        files: [{ source: 'sync/demo/read-files.ts', target: 'scripts/read-files.ts' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/README.md': '# Sync\n' });

  await writeTreeFiles(ctx.caller, {
    'scripts/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst own = 3;\nconst fourth = 4;\n',
    'scripts/read-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\nconst sixth = 6;\n',
  });

  const result =
    await $`bash ${ctx.scriptPath} ${ctx.tools} pre-push-demo ${''} scripts/read-files.ts`
      .cwd(ctx.caller)
      .nothrow()
      .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: 'scripts/list-files.ts\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, 'scripts/list-files.ts'))).toBeFalse();
  expect(existsSync(join(ctx.caller, 'scripts/read-files.ts'))).toBeTrue();
});

test('it keeps the edited old copy of a renamed file when the run did not copy the new one', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'pre-push-demo',
        files: [{ source: 'sync/demo/list-files.ts', target: 'scripts/list-files.ts' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\n',
  });

  await rm(join(ctx.tools, 'sync/demo/list-files.ts'));

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/read-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\nconst sixth = 6;\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'pre-push-demo',
        files: [{ source: 'sync/demo/read-files.ts', target: 'scripts/read-files.ts' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/README.md': '# Sync\n' });

  await writeTreeFiles(ctx.caller, {
    'scripts/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst own = 3;\nconst fourth = 4;\n',
    'scripts/read-files.ts': 'const own = 1;\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} pre-push-demo ${''} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, 'scripts/list-files.ts'))).toBeTrue();
});

test('it keeps the edited old copy of a renamed file when the run did not sync its entry', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'pre-push-demo',
        files: [{ source: 'sync/demo/list-files.ts', target: 'scripts/list-files.ts' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\n',
  });

  await rm(join(ctx.tools, 'sync/demo/list-files.ts'));

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/demo/read-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\nconst sixth = 6;\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'pre-push-demo',
        files: [{ source: 'sync/demo/read-files.ts', target: 'scripts/read-files.ts' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/README.md': '# Sync\n' });

  await writeTreeFiles(ctx.caller, {
    'scripts/list-files.ts':
      'const first = 1;\nconst second = 2;\nconst own = 3;\nconst fourth = 4;\n',
    'scripts/read-files.ts':
      'const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\nconst fifth = 5;\nconst sixth = 6;\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} socket ${''} scripts/read-files.ts`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, 'scripts/list-files.ts'))).toBeTrue();
});

test('it deletes a retired workflow whose quoted call the sync pinned to a commit', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/workflow-callers/lint.yml':
      "jobs:\n  lint:\n    uses: 'zgeoff/tools/.github/workflows/lint.yml@main'\n",
    'sync/manifest.json': JSON.stringify([
      {
        name: 'workflow-lint',
        files: [{ source: 'sync/workflow-callers/lint.yml', target: '.github/workflows/lint.yml' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });

  await writeTreeFiles(ctx.caller, {
    '.github/workflows/lint.yml':
      "jobs:\n  lint:\n    uses: 'zgeoff/tools/.github/workflows/lint.yml@0123456789abcdef0123456789abcdef01234567' # main\n",
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.github/workflows/lint.yml\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.github/workflows/lint.yml'))).toBeFalse();
});

test('it deletes a retired copy of a source that an earlier manifest took from zgeoff/skills', async () => {
  const ctx = await setupTest();

  const skills = join(ctx.directory, 'skills');

  await mkdir(skills);
  await runGit(skills, ctx.env, ['init', '-q']);

  await createGitCommit(skills, ctx.env, {
    'skills/kettle/SKILL.md': '# Kettle\n',
    'skills/kettle/references/descaling.md': '# Descaling\n',
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-kettle',
        files: [
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/SKILL.md',
            target: '.claude/skills/kettle/SKILL.md',
          },
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/references/descaling.md',
            target: '.claude/skills/kettle/references/descaling.md',
          },
        ],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-kettle',
        files: [
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/SKILL.md',
            target: '.claude/skills/kettle/SKILL.md',
          },
        ],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, {
    '.claude/skills/kettle/SKILL.md': '# Kettle\n',
    '.claude/skills/kettle/references/descaling.md': '# Descaling\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} skill-kettle ${''} ${''} ${skills}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.claude/skills/kettle/references/descaling.md\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/skills/kettle/references/descaling.md'))).toBeFalse();
});

test('it keeps a retired copy of a zgeoff/skills source when the run has no zgeoff/skills checkout', async () => {
  const ctx = await setupTest();

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-kettle',
        files: [
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/SKILL.md',
            target: '.claude/skills/kettle/SKILL.md',
          },
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/references/descaling.md',
            target: '.claude/skills/kettle/references/descaling.md',
          },
        ],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-kettle',
        files: [
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/SKILL.md',
            target: '.claude/skills/kettle/SKILL.md',
          },
        ],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, {
    '.claude/skills/kettle/references/descaling.md': '# Descaling\n',
  });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} skill-kettle`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({ exitCode: 0, stdout: '', stderr: '' });

  expect(existsSync(join(ctx.caller, '.claude/skills/kettle/references/descaling.md'))).toBeTrue();
});

test('it deletes the copy of a tools source that an entry dropped when it moved to zgeoff/skills', async () => {
  const ctx = await setupTest();

  const skills = join(ctx.directory, 'skills');

  await mkdir(skills);
  await runGit(skills, ctx.env, ['init', '-q']);
  await createGitCommit(skills, ctx.env, { 'skills/kettle/SKILL.md': '# Kettle, rewritten\n' });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/skills/kettle/SKILL.md': '# Kettle\n',
    'sync/skills/kettle/references/descaling.md': '# Descaling\n',
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-kettle',
        files: [
          { source: 'sync/skills/kettle/SKILL.md', target: '.claude/skills/kettle/SKILL.md' },
          {
            source: 'sync/skills/kettle/references/descaling.md',
            target: '.claude/skills/kettle/references/descaling.md',
          },
        ],
      },
    ]),
  });

  await runGit(ctx.tools, ctx.env, ['rm', '-q', '-r', 'sync/skills']);

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/manifest.json': JSON.stringify([
      {
        name: 'skill-kettle',
        files: [
          {
            repo: 'zgeoff/skills',
            source: 'skills/kettle/SKILL.md',
            target: '.claude/skills/kettle/SKILL.md',
          },
        ],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, {
    '.claude/skills/kettle/SKILL.md': '# Kettle, rewritten\n',
    '.claude/skills/kettle/references/descaling.md': '# Descaling\n',
  });

  const result =
    await $`bash ${ctx.scriptPath} ${ctx.tools} skill-kettle ${''} ${'.claude/skills/kettle/SKILL.md'} ${skills}`
      .cwd(ctx.caller)
      .nothrow()
      .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 0,
    stdout: '.claude/skills/kettle/references/descaling.md\n',
    stderr: '',
  });

  expect(existsSync(join(ctx.caller, '.claude/skills/kettle/SKILL.md'))).toBeTrue();
});

test('it fails on a shallow checkout of zgeoff/skills', async () => {
  const ctx = await setupTest();

  const origin = join(ctx.directory, 'skills-origin');
  const skills = join(ctx.directory, 'skills');

  await mkdir(origin);
  await runGit(origin, ctx.env, ['init', '-q']);
  await createGitCommit(origin, ctx.env, { 'skills/kettle/SKILL.md': '# Kettle\n' });
  await createGitCommit(origin, ctx.env, { 'skills/kettle/SKILL.md': '# Kettle, again\n' });
  await runGit(ctx.directory, ctx.env, ['clone', '-q', '--depth', '1', `file://${origin}`, skills]);
  await createGitCommit(ctx.tools, ctx.env, { 'sync/manifest.json': '[]' });

  const result = await $`bash ${ctx.scriptPath} ${ctx.tools} ${''} ${''} ${''} ${skills}`
    .cwd(ctx.caller)
    .nothrow()
    .quiet();

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: `remove-retired-sync-files: ${skills} is a shallow clone, so it lacks the history the cleanup reads\n`,
  });
});

test('it keeps the old pr.yml for the copy to overwrite, when the repo swaps one entry for the other', async () => {
  const ctx = await setupTest();

  const oldPr = '# repo-sync delivers this file from zgeoff/tools\nname: PR\n# old\n';
  const newPr = '# repo-sync delivers this file from zgeoff/tools\nname: PR\n# new\n';

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/pr.yml': oldPr,
    'sync/manifest.json': JSON.stringify([
      {
        name: 'workflow-bun-pr',
        files: [{ source: 'sync/pr.yml', target: '.github/workflows/pr.yml' }],
      },
    ]),
  });

  await createGitCommit(ctx.tools, ctx.env, {
    'sync/pr-checks.yml': newPr,
    'sync/manifest.json': JSON.stringify([
      {
        name: 'workflow-bun-pr',
        files: [{ source: 'sync/pr.yml', target: '.github/workflows/pr.yml' }],
      },
      {
        name: 'workflow-pr',
        files: [{ source: 'sync/pr-checks.yml', target: '.github/workflows/pr.yml' }],
      },
    ]),
  });

  await writeTreeFiles(ctx.caller, { '.github/workflows/pr.yml': oldPr });

  const result =
    await $`bash ${ctx.scriptPath} ${ctx.tools} workflow-pr, '' .github/workflows/pr.yml`
      .cwd(ctx.caller)
      .nothrow()
      .quiet();

  const left = await Bun.file(join(ctx.caller, '.github/workflows/pr.yml')).text();

  expect({ exitCode: result.exitCode, stdout: result.stdout.toString(), left }).toStrictEqual({
    exitCode: 0,
    stdout: '',
    left: oldPr,
  });
});
