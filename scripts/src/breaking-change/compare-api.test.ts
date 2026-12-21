import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv } from '@zgeoff/testing/git';
import { $ } from 'bun';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { compareAPI } from './compare-api.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, readRunFolderPrefix('.test-compare-api-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const repo = join(directory, 'repo');
  const runnerTemp = join(directory, 'runner-temp');
  const env = readGitEnv(directory);

  await mkdir(repo);
  await mkdir(runnerTemp);

  await $`git init -q -b main`.cwd(repo).env({ ...env });

  // Commits the files, and returns the commit's SHA.
  const commitFiles = async (files: Readonly<Record<string, string>>) => {
    await writeTreeFiles(repo, files);

    await $`git add -A`.cwd(repo).env({ ...env });
    await $`git commit -q --allow-empty -m change`.cwd(repo).env({ ...env });

    const sha = await $`git rev-parse HEAD`
      .cwd(repo)
      .env({ ...env })
      .text();

    return sha.trim();
  };

  // Commits the API contract the fake compare command prints, and returns the commit's SHA.
  const commitAPI = (api: string) => commitFiles({ 'api.txt': api });

  const branch = async (name: string, from: string) => {
    await $`git checkout -q -b ${name} ${from}`.cwd(repo).env({ ...env });
  };

  const checkout = async (sha: string) => {
    await $`git checkout -q ${sha}`.cwd(repo).env({ ...env });
  };

  const tag = async (name: string) => {
    await $`git tag ${name}`.cwd(repo).env({ ...env });
  };

  const readWorktrees = async () => {
    const listing = await $`git worktree list --porcelain`
      .cwd(repo)
      .env({ ...env })
      .text();

    return listing.split('\n').filter((line) => line.startsWith('worktree '));
  };

  // The worktrees that existed when each compare command ran, in the order the commands ran.
  const worktreesAtCompare: string[][] = [];

  const compare = async (stepEnv: Readonly<Record<string, string>>) => {
    const output: string[] = [];

    const exitCode = await compareAPI({
      checkout: repo,
      env: {
        ...env,
        RUNNER_TEMP: runnerTemp,
        COMPARE: 'cat api.txt',
        BASE_REF: 'main',
        ...stepEnv,
      },
      fileSystem: nodeFileSystem,
      runCommand: async (argv, options) => {
        if (argv[0] === 'bash') {
          const worktrees = await readWorktrees();

          worktreesAtCompare.push(worktrees);
        }

        return runCommand(argv, options);
      },
      writeOutput: (text) => {
        output.push(text);
      },
    });

    return { exitCode, output: output.join('') };
  };

  // Runs the step as the workflow does, as a process of its own.
  const runCLI = async (stepEnv: Readonly<Record<string, string>>) => {
    const result = await runCommand([process.execPath, join(import.meta.dir, 'compare-api.ts')], {
      cwd: repo,
      env: {
        ...env,
        RUNNER_TEMP: runnerTemp,
        COMPARE: 'cat api.txt',
        BASE_REF: 'main',
        ...stepEnv,
      },
    });

    return { exitCode: result.exitCode, output: result.stdout };
  };

  return {
    repo,
    runnerTemp,
    env,
    runCLI,
    commitFiles,
    commitAPI,
    branch,
    checkout,
    tag,
    compare,
    readWorktrees,
    worktreesAtCompare,
  };
}

test('it passes when the API is the same as the base commit', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI('add(a, b)\n// a comment\n');

  expect(head).not.toBe(base);

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: tidy a comment',
    COMPARE: 'head -n 1 api.txt',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: expect.stringContaining(`comparing with ${base}`),
  });
});

test.each([
  ['a plain title', 'feat: drop add', 1],
  ['a scoped title', 'feat(api): drop add', 1],
  ['a title with a bang', 'feat!: drop add', 0],
  ['a scoped title with a bang', 'feat(api)!: drop add', 0],
  ['a bang outside the type', 'feat: drop add!: now', 1],
])('it handles a changed API with %s', async (_name, title, exitCode) => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI('sub(a, b)\n');

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: title,
  });

  expect(result).toStrictEqual({
    exitCode,
    output: expect.stringContaining('-add(a, b)\n+sub(a, b)\n'),
  });
});

test('it compares with the last release tag when one is reachable from the base', async () => {
  const ctx = await setupTest();

  await ctx.commitAPI('add(a, b)\n');

  const released = await ctx.commitAPI('add(a, b, c)\n');

  await ctx.tag('tools-v1.2.0');

  const base = await ctx.commitAPI('sub(a, b)\n');
  const head = await ctx.commitAPI('add(a, b, c)\n');

  const result = await ctx.compare({
    AGAINST: 'last-release',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: restore add',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: expect.stringContaining(
      `comparing with ${released}: the last release tag, tools-v1.2.0`,
    ),
  });
});

test('it reads a tag of the form v1.0.0 as a release tag', async () => {
  const ctx = await setupTest();
  const released = await ctx.commitAPI('add(a, b)\n');

  await ctx.tag('v1.0.0');

  const base = await ctx.commitAPI('sub(a, b)\n');
  const head = await ctx.commitAPI('sub(a, b)\n// a comment\n');

  const result = await ctx.compare({
    AGAINST: 'last-release',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat: swap add for sub',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining(`comparing with ${released}: the last release tag, v1.0.0`),
  });
});

test('it compares with the merge base when no release tag is reachable from it', async () => {
  const ctx = await setupTest();
  const split = await ctx.commitAPI('add(a, b)\n');

  await ctx.tag('not-a-release');
  await ctx.branch('feature', split);

  const head = await ctx.commitFiles({ 'unrelated.txt': 'x\n' });

  await ctx.branch('moved', split);

  const base = await ctx.commitAPI('sub(a, b)\n');

  await ctx.tag('v2.0.0');
  await ctx.checkout(head);

  const result = await ctx.compare({
    AGAINST: 'last-release',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: nothing',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: expect.stringContaining(
      `comparing with ${split}: the merge base of the pull request with its base branch, since no`,
    ),
  });
});

test('it ignores a tag that only starts like a release tag', async () => {
  const ctx = await setupTest();
  const released = await ctx.commitAPI('add(a, b)\n');

  await ctx.tag('v1.0.0');
  await ctx.commitAPI('sub(a, b)\n');
  await ctx.tag('v1.2.3docs');

  const base = await ctx.commitAPI('sub(a, b)\n// a comment\n');
  const head = await ctx.commitAPI('sub(a, b)\n// two comments\n');

  const result = await ctx.compare({
    AGAINST: 'last-release',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: nothing',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining(`comparing with ${released}: the last release tag, v1.0.0`),
  });
});

test('it ignores a release tag on a commit the base does not contain', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');

  await ctx.commitAPI('sub(a, b)\n');
  await ctx.tag('v2.0.0');

  const head = await ctx.commitAPI('mul(a, b)\n');

  const result = await ctx.compare({
    AGAINST: 'last-release',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: nothing',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining(
      `comparing with ${base}: the merge base of the pull request with its base branch, since no`,
    ),
  });
});

test('it fails with the stderr of a compare command that fails only at the against commit', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');

  const head = await ctx.commitFiles({
    'api.txt': 'add(a, b)\n',
    'contract.txt': 'add(a, b)\n',
  });

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat!: anything',
    COMPARE: 'cat contract.txt',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringMatching(
      new RegExp(`exited with 1 at the commit ${base}.*No such file or directory`, 'su'),
    ),
  });
});

test('it fails with the stderr of a compare command that fails at the head', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI('add(a, b)\n// a comment\n');

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat!: anything',
    COMPARE: 'test "$(wc -l < api.txt)" = 1 || { echo the contract is broken >&2; exit 3; }',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringMatching(
      /exited with 3 at the pull request head.*the contract is broken/su,
    ),
  });
});

// With one shared line before the changed ones, the diff has 4 lines and 2 more for each changed line.
test.each([
  ['exactly 300 lines', 148, 300, undefined],
  ['302 lines', 149, 300, '... 2 more lines'],
])(
  'it prints %s of a diff, cut only when it is over the cap',
  async (_name, changedLines, printedLines, marker) => {
    const ctx = await setupTest();
    const base = await ctx.commitAPI('start\n');
    const head = await ctx.commitAPI('start\n');

    const result = await ctx.compare({
      AGAINST: 'base',
      BASE_SHA: base,
      HEAD_SHA: head,
      TITLE: 'fix: nothing',
      COMPARE: `echo shared; seq 1 ${changedLines} | sed "s/^/$(git rev-parse HEAD) /"`,
    });

    const lines = result.output.split('\n');
    const diffStart = lines.indexOf('--- against');

    const diffLines = lines
      .slice(diffStart)
      .filter((line) => !line.startsWith('::error::') && line !== '');

    const printed = diffLines.filter((line) => !line.startsWith('... '));

    expect({
      printed: printed.length,
      marker: diffLines.find((line) => line.startsWith('... ')),
    }).toStrictEqual({ printed: printedLines, marker });
  },
);

test('it removes its worktree and its folder, and runs the head after the baseline tree is gone', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI('sub(a, b)\n');

  await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat: change',
  });

  const worktrees = await ctx.readWorktrees();
  const leftovers = await readdir(ctx.runnerTemp);

  expect({
    during: ctx.worktreesAtCompare,
    worktrees,
    leftovers,
  }).toStrictEqual({
    during: [
      [`worktree ${ctx.repo}`, `worktree ${join(ctx.runnerTemp, 'breaking-change', 'against')}`],
      [`worktree ${ctx.repo}`],
    ],
    worktrees: [`worktree ${ctx.repo}`],
    leftovers: [],
  });
});

test.each([
  ['the outputs match', 'fix: nothing', 'add(a, b)\n', 'cat api.txt'],
  ['the outputs differ and the title has no bang', 'feat: change', 'sub(a, b)\n', 'cat api.txt'],
  ['the head command fails', 'feat: change', 'sub(a, b)\n', 'test "$(git rev-parse HEAD)" = x'],
])('it removes its worktree when %s', async (_name, title, headAPI, compare) => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI(headAPI);

  await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: title,
    COMPARE: compare,
  });

  const worktrees = await ctx.readWorktrees();
  const leftovers = await readdir(ctx.runnerTemp);

  expect(ctx.worktreesAtCompare[0]).toHaveLength(2);

  expect({ worktrees, leftovers }).toStrictEqual({
    worktrees: [`worktree ${ctx.repo}`],
    leftovers: [],
  });
});

test('it installs the head dependencies before it runs the command at the head', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.gitignore': 'node_modules\n',
    'package.json': '{"name":"app","dependencies":{"dep":"file:./dep"}}\n',
    'dep/package.json': '{"name":"dep","version":"1.0.0","main":"index.js"}\n',
    'dep/index.js': "module.exports = 'add(a, b)';\n",
  });

  await $`bun install`
    .cwd(ctx.repo)
    .env({ ...ctx.env })
    .quiet();

  const base = await ctx.commitFiles({});

  await rm(join(ctx.repo, 'node_modules'), { recursive: true, force: true });

  const head = await ctx.commitFiles({ 'unrelated.txt': 'x\n' });

  const result = await ctx.runCLI({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: nothing',
    COMPARE: `${process.execPath} -e "console.log(require('dep'))"`,
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: expect.stringContaining('the API is the same'),
  });
});

test('it reports a removed line when a command leaves read-only files where the diff inputs go', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI('sub(a, b)\n');

  const plant = [
    'cat api.txt',
    'dir="$RUNNER_TEMP/breaking-change"',
    'mkdir -p "$dir/diff"',
    'for file in "$dir/against.txt" "$dir/head.txt" "$dir/diff/against.txt" "$dir/diff/head.txt"',
    'do touch "$file"; chmod 444 "$file"; done',
  ].join('; ');

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat: change',
    COMPARE: plant,
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining('-add(a, b)\n+sub(a, b)\n'),
  });
});

test('it fails when AGAINST names neither last-release nor base', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');

  const result = await ctx.compare({
    AGAINST: 'yesterday',
    BASE_SHA: base,
    HEAD_SHA: base,
    TITLE: 'fix: nothing',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining('AGAINST must be last-release or base'),
  });
});

test('it passes a contract that only grew, without a breaking mark', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');
  const head = await ctx.commitAPI('add(a, b)\nsub(a, b)\n');

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat: add sub',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: expect.stringContaining('+sub(a, b)\nthe API only grew'),
  });
});

test.each([
  ['a removed line', 'add(a, b)\nsub(a, b)\n', 'add(a, b)\n'],
  ['a changed line', 'add(a, b)\nsub(a, b)\n', 'add(a, b)\nsub(a, b, c)\n'],
  ['a line replaced by another', 'add(a, b)\n', 'sub(a, b)\n'],
])('it fails %s without a breaking mark', async (_name, baseAPI, headAPI) => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI(baseAPI);
  const head = await ctx.commitAPI(headAPI);

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'feat: change',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining('mark the pull request title as breaking'),
  });
});

test('it compares with the merge base when the base branch has moved past the branch point', async () => {
  const ctx = await setupTest();
  const split = await ctx.commitAPI('add(a, b)\n');

  await ctx.branch('feature', split);

  const head = await ctx.commitFiles({ 'unrelated.txt': 'x\n' });

  await ctx.branch('moved', split);

  const base = await ctx.commitAPI('sub(a, b)\n');

  await ctx.checkout(head);

  const result = await ctx.compare({
    AGAINST: 'base',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: nothing',
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    output: expect.stringContaining(
      `comparing with ${split}: the merge base of the pull request with its base branch`,
    ),
  });
});

test('it searches for the release tag from the merge base', async () => {
  const ctx = await setupTest();
  const released = await ctx.commitAPI('add(a, b)\n');

  await ctx.tag('v1.0.0');

  const split = await ctx.commitAPI('sub(a, b)\n');

  await ctx.branch('feature', split);

  const head = await ctx.commitFiles({ 'unrelated.txt': 'x\n' });

  await ctx.branch('moved', split);
  await ctx.commitAPI('mul(a, b)\n');

  const base = await ctx.commitAPI('div(a, b)\n');

  await ctx.tag('v2.0.0');
  await ctx.checkout(head);

  const result = await ctx.compare({
    AGAINST: 'last-release',
    BASE_SHA: base,
    HEAD_SHA: head,
    TITLE: 'fix: nothing',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    output: expect.stringContaining(`comparing with ${released}: the last release tag, v1.0.0`),
  });
});

test('it throws with the stderr of a failed merge-base lookup', async () => {
  const ctx = await setupTest();
  const base = await ctx.commitAPI('add(a, b)\n');

  await expect(
    ctx.compare({
      AGAINST: 'base',
      BASE_SHA: base,
      HEAD_SHA: '0000000000000000000000000000000000000000',
      TITLE: 'fix: nothing',
    }),
  ).rejects.toThrowWithMessage(Error, /^git merge-base failed: .*Not a valid commit name/su);
});
