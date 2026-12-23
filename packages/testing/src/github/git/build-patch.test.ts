import { expect, test } from 'bun:test';
import { createTempDir } from '../../fs/create-temp-dir.ts';
import { createGitRepo } from '../../git/create-git-repo.ts';
import { readGitEnv } from '../../git/read-git-env.ts';
import { runGit } from '../../git/run-git.ts';
import { buildPatch } from './build-patch.ts';

test.each([
  [
    'two changes far apart',
    Array.from({ length: 20 }, (_, index) => `line ${index}\n`).join(''),
    Array.from({ length: 20 }, (_, index) => `line ${index}\n`)
      .join('')
      .replace('line 2\n', 'two\n')
      .replace('line 17\n', ''),
  ],
  [
    'changes close enough to share a hunk',
    Array.from({ length: 20 }, (_, index) => `line ${index}\n`).join(''),
    Array.from({ length: 20 }, (_, index) => `line ${index}\n`)
      .join('')
      .replace('line 4\n', '')
      .replace('line 9\n', 'nine\n'),
  ],
  ['a new file', '', 'one\ntwo\n'],
  ['an emptied file', 'one\ntwo\n', ''],
  ['a lost final newline', 'one\ntwo\n', 'one\ntwo'],
  ['an added first line', 'one\n', 'zero\none\n'],
])('it gives the hunks that git diff gives for %s', async (_title, before, after) => {
  const home = createTempDir('home');
  const env = readGitEnv(home.path);

  const repo = await createGitRepo(env, [
    { message: 'init', files: { file: before } },
    { message: 'change', files: { file: after } },
  ]);

  const diff = await runGit(repo.path, env, ['diff', '--no-color', 'HEAD~1', 'HEAD']);

  // git names the enclosing line after a hunk header, which GitHub's patch does too, but a client
  // reads only the ranges.
  const hunks = diff
    .slice(diff.indexOf('\n@@') + 1)
    .replaceAll(/^(?<header>@@ [^@]+ @@).*$/gmu, '$<header>')
    .replace(/\n$/u, '');

  expect(buildPatch(before, after).text).toBe(hunks);
});

test('it counts the added and removed lines', () => {
  expect(buildPatch('a\nb\nc\n', 'a\nB\nB2\nc\n')).toMatchObject({ additions: 2, deletions: 1 });
});
