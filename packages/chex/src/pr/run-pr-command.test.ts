import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { runGit } from '@zgeoff/testing/git';
import manifest from '../../package.json' with { type: 'json' };
import { createCommitlintMemo } from '../test-utils/create-commitlint-memo.ts';
import { createPrRepo } from '../test-utils/create-pr-repo.ts';
import { writeStubGh } from '../test-utils/write-stub-gh.ts';
import { makePrDeps } from './make-pr-deps.ts';
import { runPrCommand } from './run-pr-command.ts';

// The git repo and commitlint are real, and gh is a stand-in program, so nothing calls GitHub. The
// e2e tests start the chex bin, which passes gh's own output through.
async function setupTest() {
  const home = createTempDir('run-pr-command').path;

  const repo = await createPrRepo(home, join(import.meta.dir, '../../../../node_modules'));

  // Only git and node: a commitlint installed on this machine must stay off the PATH, so that the
  // repo's own node_modules decide whether the repo has one.
  const toolsBin = join(home, 'tools-bin');

  await mkdir(toolsBin);
  await symlink(Bun.which('git') ?? '/usr/bin/git', join(toolsBin, 'git'));
  await symlink(Bun.which('node') ?? '/usr/bin/node', join(toolsBin, 'node'));

  const ghFolder = join(home, 'gh-stub');

  const gh = await writeStubGh(ghFolder);

  const runProgram = createCommitlintMemo();

  const runPr = async (
    args: readonly string[],
    stdin?: string,
    cwd = repo.work,
    extraEnv: Readonly<Record<string, string>> = {},
  ) => {
    const env = {
      ...repo.env,
      ...gh.env,
      PATH: `${gh.binFolder}:${toolsBin}:/usr/bin:/bin`,
      ...extraEnv,
    };

    let stdout = '';
    let stderr = '';

    const exitCode = await runPrCommand(args, {
      ...makePrDeps({ cwd, env }),
      runProgram,
      runGh: async (ghArgs, ghStdin) => {
        const child = Bun.spawn([join(gh.binFolder, 'gh'), ...ghArgs], {
          cwd,
          env,
          stdin: ghStdin ?? 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
        });

        const [code, out, err] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]);

        stdout += out;
        stderr += err;

        return code;
      },
      readStdin: () => Promise.resolve(Buffer.from(stdin ?? '')),
      writeError: (text) => {
        stderr += text;
      },
    });

    return { exitCode, stdout, stderr };
  };

  const goodBody = '## Description\n\nA retry budget for uploads.\n\n## Checks\n\n- [ ] chex\n';

  const writeBody = async (text: string) => {
    const path = join(home, 'body.md');

    await writeFile(path, text);

    return path;
  };

  return { home, repo, gh, ghFolder, runPr, goodBody, writeBody };
}

test('it runs gh with the same arguments when both checks pass', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);

  const args = [
    '--title',
    'feat(upload): retry a refused upload',
    '--body-file',
    bodyPath,
    '--draft',
  ];

  await ctx.repo.switchToNewBranch('feat-retry');
  await ctx.repo.commit({ 'src/retry.ts': 'export const retry = 3;\n' });
  await ctx.repo.pushBranch('feat-retry');

  const result = await ctx.runPr(['create', ...args]);

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 0,
    calls: [['pr', 'create', ...args]],
  });
});

test('it returns the exit code of gh', async () => {
  const ctx = await setupTest();

  await writeStubGh(ctx.ghFolder, { exitCode: 3 });

  const bodyPath = await ctx.writeBody(ctx.goodBody);
  const result = await ctx.runPr(['create', '-t', 'feat: add a retry', '-F', bodyPath]);

  expect(result.exitCode).toBe(3);
});

test('it prints a title over 72 characters and an upper-case subject, and runs no gh', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);

  const title =
    `feat(upload): Retry a refused upload ${'and then retry it again '.repeat(3)}`.trim();

  const result = await ctx.runPr(['create', '-t', title, '-F', bodyPath]);

  expect({
    exitCode: result.exitCode,
    stdout: result.stdout,
    calls: await ctx.gh.readCalls(),
  }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    calls: [],
  });

  expect(result.stderr.split('\n').filter((line) => line.startsWith('pr-title: '))).toStrictEqual([
    'pr-title: header must be lower-case [header-case]',
    'pr-title: header must not be longer than 72 characters, current length is 108 [header-max-length]',
    'pr-title: subject must be lower-case [subject-case]',
  ]);
});

test.each([
  {
    case: 'a create, which reserves room for a four-digit number',
    args: ['create', '-t', `fix: ${'a'.repeat(60)}`, '-F'],
    expected:
      'pr-title: the title is 65 characters, and a squash merge adds " (#<number>)" for the PR\'s number, which takes 8 characters when the number has 4 digits and makes 73; keep the title to 64 or fewer',
  },
  {
    case: 'an edit that names the PR by number',
    args: ['edit', '2203', '-t', `fix: ${'a'.repeat(61)}`],
    expected:
      'pr-title: the title is 66 characters, and a squash merge adds " (#2203)", which makes 74; keep the title to 64 or fewer',
  },
])('it refuses a title that fits commitlint but not the squash subject, for $case', async (row) => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);

  const args = row.args[0] === 'create' ? [...row.args, bodyPath] : row.args;

  const result = await ctx.runPr(args);

  expect({
    exitCode: result.exitCode,
    errors: result.stderr.split('\n').filter((line) => line.startsWith('pr-title: ')),
    calls: await ctx.gh.readCalls(),
  }).toStrictEqual({ exitCode: 1, errors: [row.expected], calls: [] });
});

test.each([
  { case: 'a revert title of 69 characters', title: `Revert "fix: ${'a'.repeat(55)}"` },
  { case: 'a revert title of 74 characters', title: `Revert "fix: ${'a'.repeat(60)}"` },
])('it applies no length limit to $case', async (row) => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);
  const result = await ctx.runPr(['create', '-t', row.title, '-F', bodyPath]);
  const calls = await ctx.gh.readCalls();

  expect({
    errors: result.stderr.split('\n').filter((line) => line.startsWith('pr-title: ')),
    calls: calls.length,
  }).toStrictEqual({ errors: [], calls: 1 });
});

test('it counts an emoji title as commitlint does and prints one length error', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);
  const result = await ctx.runPr(['create', '-t', `fix: ${'😀'.repeat(30)}`, '-F', bodyPath]);

  expect(result.stderr.split('\n').filter((line) => line.startsWith('pr-title: '))).toStrictEqual([
    'pr-title: the title is 65 characters, and a squash merge adds " (#<number>)" for the PR\'s number, which takes 8 characters when the number has 4 digits and makes 73; keep the title to 64 or fewer',
  ]);
});

test('it accepts a 64-character title for a create', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);
  const result = await ctx.runPr(['create', '-t', `fix: ${'a'.repeat(59)}`, '-F', bodyPath]);

  expect(result.stderr).not.toContain('pr-title:');
});

test('it prints every title and body error at once', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('## Summary\n\nText.\n');
  const result = await ctx.runPr(['create', '-t', 'Add a retry', '-F', bodyPath]);

  expect({ exitCode: result.exitCode, lines: result.stderr.split('\n') }).toStrictEqual({
    exitCode: 1,
    lines: [
      'pr-title: header must be lower-case [header-case]',
      'pr-title: subject may not be empty [subject-empty]',
      'pr-title: type may not be empty [type-empty]',
      'pr-body: Summary: "## Summary" is not an allowed heading; use Description, Next steps, Checks, Verification, in that order, or move the text into Description.',
      'pr-body: Description: the body has no "## Description" section; add one.',
      '',
    ],
  });
});

test('it reports a missing Description', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('## Checks\n\n- [ ] chex\n');
  const result = await ctx.runPr(['create', '-t', 'feat: add a retry', '-F', bodyPath]);

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: 1,
    stderr: 'pr-body: Description: the body has no "## Description" section; add one.\n',
  });
});

test('it reports a changed doc with no Checks section, from the pushed branch against origin main', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('## Description\n\nA guide for uploads.\n');

  await ctx.repo.switchToNewBranch('docs-guide');
  await ctx.repo.commit({ 'docs/guide.md': '# Guide\n' });
  await ctx.repo.pushBranch('docs-guide');

  const result = await ctx.runPr(['create', '-t', 'docs: add an upload guide', '-F', bodyPath]);

  expect({
    exitCode: result.exitCode,
    stderr: result.stderr,
    calls: await ctx.gh.readCalls(),
  }).toStrictEqual({
    exitCode: 1,
    stderr:
      'pr-body: Checks: the PR changes doc or skill files (docs/guide.md) but the body has no "## Checks" section; add one with the chex, Deslop and Cold read lines.\n',
    calls: [],
  });
});

test('it reports a Deslop hash that is not in the branch history', async () => {
  const ctx = await setupTest();

  await ctx.repo.switchToNewBranch('side');

  const stray = await ctx.repo.commit({ 'src/side.ts': 'export const side = 1;\n' });

  await runGit(ctx.repo.work, ctx.repo.env, ['switch', '--quiet', 'main']);

  await ctx.repo.switchToNewBranch('docs-guide');
  await ctx.repo.commit({ 'docs/guide.md': '# Guide\n' });
  await ctx.repo.pushBranch('docs-guide');

  const bodyPath = await ctx.writeBody(
    `## Description\n\nA guide.\n\n## Checks\n\n- [ ] chex\n- [x] Deslop (${stray.slice(0, 7)})\n`,
  );

  const result = await ctx.runPr(['create', '-t', 'docs: add an upload guide', '-F', bodyPath]);

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: 1,
    stderr: `pr-body: Checks: Deslop (${stray.slice(0, 7)}) is not in this branch's history; re-run the check on the branch and update the sha.\n`,
  });
});

test('it says that unpushed commits are not in the PR and checks the pushed head', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);

  await ctx.repo.switchToNewBranch('feat-retry');
  await ctx.repo.commit({ 'src/retry.ts': 'export const retry = 3;\n' });
  await ctx.repo.pushBranch('feat-retry');
  await ctx.repo.commit({ 'docs/guide.md': '# Guide\n' });

  const result = await ctx.runPr(['create', '-t', 'feat: add a retry', '-F', bodyPath]);

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: 0,
    stderr:
      'pr: feat-retry has 1 commit that origin lacks, and the checks do not see them; push first when the PR must hold them\na note on stderr\n',
  });
});

test('it finds the changed docs when the PR is opened from a subfolder', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('## Description\n\nA guide for uploads.\n');

  await ctx.repo.switchToNewBranch('docs-guide');
  await ctx.repo.commit({ 'docs/guide.md': '# Guide\n', 'src/keep.ts': 'export const k = 1;\n' });
  await ctx.repo.pushBranch('docs-guide');

  const result = await ctx.runPr(
    ['create', '-t', 'docs: add an upload guide', '-F', bodyPath],
    undefined,
    join(ctx.repo.work, 'src'),
  );

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    calls: [],
  });
});

test('it runs gh straight away for --help', async () => {
  const ctx = await setupTest();
  const result = await ctx.runPr(['create', '--help']);

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 0,
    calls: [['pr', 'create', '--help']],
  });
});

test('it reads --body-file /dev/stdin once and gives gh the same bytes', async () => {
  const ctx = await setupTest();

  const result = await ctx.runPr(
    ['create', '-t', 'feat: add a retry', '--body-file', '/dev/stdin'],
    ctx.goodBody,
  );

  expect({ exitCode: result.exitCode, stdin: await ctx.gh.readStdin() }).toStrictEqual({
    exitCode: 0,
    stdin: ctx.goodBody,
  });
});

test('it checks the base that branch.<head>.gh-merge-base names', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('## Description\n\nA guide.\n');

  await ctx.repo.switchToNewBranch('release');
  await ctx.repo.commit({ 'docs/guide.md': '# Guide\n' });
  await ctx.repo.pushBranch('release');
  await ctx.repo.switchToNewBranch('docs-more');
  await ctx.repo.commit({ 'src/more.ts': 'export const more = 1;\n' });
  await ctx.repo.pushBranch('docs-more');

  await runGit(ctx.repo.work, ctx.repo.env, [
    'config',
    'branch.docs-more.gh-merge-base',
    'release',
  ]);

  // Against release the PR holds no doc, so it needs no Checks section.
  const result = await ctx.runPr(['create', '-t', 'feat: add more', '-F', bodyPath]);

  expect(result.exitCode).toBe(0);
});

test('it reads the body from stdin once, and gives gh the same bytes', async () => {
  const ctx = await setupTest();

  const result = await ctx.runPr(
    ['create', '-t', 'feat: add a retry', '--body-file', '-'],
    ctx.goodBody,
  );

  expect({
    exitCode: result.exitCode,
    calls: await ctx.gh.readCalls(),
    stdin: await ctx.gh.readStdin(),
  }).toStrictEqual({
    exitCode: 0,
    calls: [['pr', 'create', '-t', 'feat: add a retry', '--body-file', '-']],
    stdin: ctx.goodBody,
  });
});

test('it checks a body from stdin and runs no gh when it fails', async () => {
  const ctx = await setupTest();

  const result = await ctx.runPr(
    ['create', '-t', 'feat: add a retry', '-F', '-'],
    '## Checks\n\n- [ ] chex\n',
  );

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    calls: [],
  });
});

test('it notes a check that cannot run and goes on to gh, when the repo installs no commitlint', async () => {
  const ctx = await setupTest();

  await rm(join(ctx.repo.work, 'node_modules'));

  const bodyPath = await ctx.writeBody(ctx.goodBody);
  const result = await ctx.runPr(['create', '-t', 'Not a conventional title', '-F', bodyPath]);

  expect({
    exitCode: result.exitCode,
    stderr: result.stderr,
    calls: await ctx.gh.readCalls(),
  }).toStrictEqual({
    exitCode: 0,
    stderr:
      'pr: the title check skipped, because the repo does not install commitlint; add @commitlint/cli as a devDependency to run it; CI checks the PR\na note on stderr\n',
    calls: [['pr', 'create', '-t', 'Not a conventional title', '-F', bodyPath]],
  });
});

test('it checks the title from a subfolder of a repo that installs commitlint without the shared config', async () => {
  const ctx = await setupTest();

  const modules = join(ctx.repo.work, 'node_modules');

  await rm(modules);
  await mkdir(join(modules, '.bin'), { recursive: true });

  await symlink(
    join(import.meta.dir, '../../../../node_modules/.bin/commitlint'),
    join(modules, '.bin/commitlint'),
  );

  const result = await ctx.runPr(
    ['create', '-t', 'feat: Add a retry', '-b', ctx.goodBody],
    undefined,
    join(ctx.repo.work, 'src'),
  );

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: 1,
    stderr:
      'pr-title: header must be lower-case [header-case]\npr-title: subject must be lower-case [subject-case]\n',
  });
});

test('it notes the git facts it cannot read, still checks the body without them, and goes on to gh', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody(ctx.goodBody);

  const result = await ctx.runPr([
    'create',
    '-t',
    'feat: add a retry',
    '-F',
    bodyPath,
    '--base',
    'no-such-branch',
  ]);

  const calls = await ctx.gh.readCalls();

  expect({
    exitCode: result.exitCode,
    note: result.stderr
      .split('\n')[0]
      ?.startsWith('pr: the body checks that read git skipped, because git fetch failed'),
    calls: calls.length,
  }).toStrictEqual({ exitCode: 0, note: true, calls: 1 });
});

test('it checks the body without git facts and refuses a bad body when git cannot answer', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('## Checks\n\n- [ ] chex\n');

  const result = await ctx.runPr([
    'create',
    '-t',
    'feat: add a retry',
    '-F',
    bodyPath,
    '--base',
    'no-such-branch',
  ]);

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    calls: [],
  });
});

test('it notes a body file it cannot read and goes on to gh', async () => {
  const ctx = await setupTest();

  const result = await ctx.runPr([
    'create',
    '-t',
    'feat: add a retry',
    '-F',
    join(ctx.home, 'missing.md'),
  ]);

  const calls = await ctx.gh.readCalls();

  expect({
    exitCode: result.exitCode,
    note: result.stderr.startsWith('pr: the body check skipped, because '),
    calls: calls.length,
  }).toStrictEqual({ exitCode: 0, note: true, calls: 1 });
});

test('it skips both checks with a notice when --repo is not the origin', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('not a body');
  const result = await ctx.runPr(['create', '-R', 'other/repo', '-t', 'Bad title', '-F', bodyPath]);

  expect({
    exitCode: result.exitCode,
    stderr: result.stderr,
    calls: await ctx.gh.readCalls(),
  }).toStrictEqual({
    exitCode: 0,
    stderr:
      "pr: the title and body checks skipped, because --repo other/repo is not this checkout's origin, so its rules and commits do not apply; CI checks the PR\na note on stderr\n",
    calls: [['pr', 'create', '-R', 'other/repo', '-t', 'Bad title', '-F', bodyPath]],
  });
});

test('it skips both checks when the PR URL of an edit names another repo', async () => {
  const ctx = await setupTest();

  const result = await ctx.runPr([
    'edit',
    'https://github.com/other/repo/pull/12',
    '-t',
    'Bad title',
  ]);

  const calls = await ctx.gh.readCalls();

  expect({ exitCode: result.exitCode, calls: calls.length }).toStrictEqual({
    exitCode: 0,
    calls: 1,
  });

  expect(result.stderr).toContain('the PR URL names github.com/other/repo is not');
});

test('it skips both checks when GH_REPO names another repo', async () => {
  const ctx = await setupTest();
  const bodyPath = await ctx.writeBody('not a body');

  const result = await ctx.runPr(
    ['create', '-t', 'Bad title', '-F', bodyPath],
    undefined,
    undefined,
    {
      GH_REPO: 'other/repo',
    },
  );

  const calls = await ctx.gh.readCalls();

  expect({ exitCode: result.exitCode, calls: calls.length }).toStrictEqual({
    exitCode: 0,
    calls: 1,
  });

  expect(result.stderr).toContain('GH_REPO other/repo is not');
});

test.each([
  { case: 'no title', args: ['--body', 'text'], flag: '--title' },
  { case: 'no body', args: ['--title', 'feat: x'], flag: '--body-file' },
  { case: 'a fill flag', args: ['--title', 'feat: x', '--body', 'b', '--fill'], flag: '--fill' },
])('it exits 2 and runs no gh for a create with $case', async (row) => {
  const ctx = await setupTest();
  const result = await ctx.runPr(['create', ...row.args]);

  expect({
    exitCode: result.exitCode,
    names: result.stderr.includes(row.flag),
    calls: await ctx.gh.readCalls(),
  }).toStrictEqual({ exitCode: 2, names: true, calls: [] });
});

test('it runs gh straight away for an edit that sets neither title nor body', async () => {
  const ctx = await setupTest();

  await rm(join(ctx.repo.work, 'node_modules'));

  const result = await ctx.runPr(['edit', '12', '--add-label', 'bug']);

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 0,
    calls: [['pr', 'edit', '12', '--add-label', 'bug']],
  });
});

test('it checks only the title of an edit that sets a title, with no gh pr view', async () => {
  const ctx = await setupTest();
  const result = await ctx.runPr(['edit', '12', '--title', 'Not conventional']);

  expect({ exitCode: result.exitCode, calls: await ctx.gh.readCalls() }).toStrictEqual({
    exitCode: 1,
    calls: [],
  });
});

test('it reads the base and head of the PR from gh for an edit that sets a body', async () => {
  const ctx = await setupTest();

  await ctx.repo.switchToNewBranch('docs-guide');

  const head = await ctx.repo.commit({ 'docs/guide.md': '# Guide\n' });

  await ctx.repo.pushBranch('docs-guide');

  const bodyPath = await ctx.writeBody('## Description\n\nA guide.\n');

  const stub = await writeStubGh(ctx.ghFolder, {
    view: JSON.stringify({ baseRefName: 'main', headRefOid: head }),
  });

  const result = await ctx.runPr(['edit', '12', '-F', bodyPath]);

  expect({
    exitCode: result.exitCode,
    stderr: result.stderr,
    calls: await stub.readCalls(),
  }).toStrictEqual({
    exitCode: 1,
    stderr:
      'pr-body: Checks: the PR changes doc or skill files (docs/guide.md) but the body has no "## Checks" section; add one with the chex, Deslop and Cold read lines.\n',
    calls: [['pr', 'view', '12', '--json', 'baseRefName,headRefOid']],
  });
});

test('it exports the pr command, which the agent hook reads to know that chex has it', () => {
  const target = manifest.exports['./pr'];

  expect(target).toBe('./src/pr/run-pr-command.ts');
  expect(existsSync(join(import.meta.dir, '../..', target))).toBe(true);
});
