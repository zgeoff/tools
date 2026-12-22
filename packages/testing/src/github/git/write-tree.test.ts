import { expect, test } from 'bun:test';
import { createTempDir } from '../../fs/create-temp-dir.ts';
import { createGitRepo } from '../../git/create-git-repo.ts';
import { readGitEnv } from '../../git/read-git-env.ts';
import { runGit } from '../../git/run-git.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const home = createTempDir('home');

  return { env: readGitEnv(home.path), github: createFakeGitHub() };
}

test('it gives blobs, trees and commits the shas that git gives the same content', async () => {
  const ctx = setupTest();

  const first = {
    'b.txt': 'b\n',
    'a/nested/file.ts': 'export {};\n',
    'a.ts': 'sorts before the folder a\n',
    'a-b': 'so does this\n',
    link: { symlink: 'b.txt' },
    'bytes.bin': new Uint8Array([0, 255, 10]),
  };

  const second = { 'b.txt': null, 'a/nested/other.ts': 'export {};\n' };

  const repo = await createGitRepo(ctx.env, [
    { message: 'init', files: first },
    { message: 'change', files: second },
  ]);

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: first });
  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: second });

  const tree = await runGit(repo.path, ctx.env, ['rev-parse', 'HEAD^{tree}']);

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const commit = ctx.github.commits.read({ repo: 'acme/kiln', sha: head });

  expect([commit?.tree, head, commit?.parents]).toStrictEqual([
    tree.trim(),
    repo.commits[1] ?? '',
    [repo.commits[0] ?? ''],
  ]);
});

test('it keeps the offset of a commit date, as git does', async () => {
  const ctx = setupTest();
  const date = '2026-03-04T05:06:07+02:00';

  const repo = await createGitRepo(ctx.env, [{ message: 'init', files: { 'a.txt': 'a' }, date }]);

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const commit = ctx.github.commits.seed({
    repo: 'acme/kiln',
    files: { 'a.txt': 'a' },
    message: 'init',
    author: { date },
  });

  expect(commit.sha).toBe(repo.commits[0] ?? '');
});
