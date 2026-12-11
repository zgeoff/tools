import { expect, test } from 'bun:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { createGitOrigin, createGitRepo, readGitEnv, runGit } from '@zgeoff/testing/git';
import { runNextVersions } from './run-next-versions.ts';

async function setupTest() {
  const home = createTempDir('home');
  const env = readGitEnv(home.path);

  const origin = await createGitOrigin(env);

  const createRepo = async (workspaces: readonly string[]) => {
    const repo = await createGitRepo(env, [
      {
        message: 'main',
        files: {
          'package.json': JSON.stringify({ name: 'kite', private: true, workspaces }),
          'release-please-config.json': JSON.stringify({ packages: { '.': {} } }),
          '.release-please-manifest.json': JSON.stringify({ '.': '8.25.0' }),
          'packages/api/package.json': JSON.stringify({ name: '@kite/api', version: '8.25.0' }),
          'packages/client/package.json': JSON.stringify({
            name: '@kite/client',
            version: '8.25.0',
            dependencies: { '@kite/api': 'workspace:*' },
          }),
        },
      },
    ]);

    await runGit(repo.path, env, ['remote', 'add', 'origin', origin.path]);
    await runGit(repo.path, env, ['push', '--quiet', 'origin', 'main']);

    return repo.path;
  };

  const pushReleaseBranch = async (repoRoot: string, version: string) => {
    await runGit(repoRoot, env, ['switch', '--quiet', '-c', 'release']);

    await writeFile(
      join(repoRoot, '.release-please-manifest.json'),
      JSON.stringify({ '.': version }),
    );

    await runGit(repoRoot, env, ['commit', '--quiet', '-am', 'release']);

    await runGit(repoRoot, env, [
      'push',
      '--quiet',
      'origin',
      'release:refs/heads/release-please--branches--main',
    ]);

    await runGit(repoRoot, env, ['switch', '--quiet', 'main']);
  };

  const run = (repoRoot: string) =>
    runNextVersions({
      repoRoot,
      releaseBranch: 'release-please--branches--main',
      runNumber: 1234,
      env,
    });

  const breakOrigin = (repoRoot: string) =>
    runGit(repoRoot, env, ['remote', 'set-url', 'origin', join(repoRoot, 'gone')]);

  return { createRepo, pushReleaseBranch, run, breakOrigin };
}

test('it rewrites each package to the release branch version with the run number', async () => {
  const ctx = await setupTest();
  const repoRoot = await ctx.createRepo(['packages/*']);

  await ctx.pushReleaseBranch(repoRoot, '9.0.0');

  const next = await ctx.run(repoRoot);

  expect(next).toStrictEqual([
    {
      folder: 'packages/api',
      name: '@kite/api',
      version: '9.0.0-next.1234',
      manifest: { name: '@kite/api', version: '9.0.0-next.1234', publishConfig: { tag: 'next' } },
    },
    {
      folder: 'packages/client',
      name: '@kite/client',
      version: '9.0.0-next.1234',
      manifest: {
        name: '@kite/client',
        version: '9.0.0-next.1234',
        publishConfig: { tag: 'next' },
        dependencies: { '@kite/api': '9.0.0-next.1234' },
      },
    },
  ]);
});

test('it writes the next version and the pinned sibling into package.json', async () => {
  const ctx = await setupTest();
  const repoRoot = await ctx.createRepo(['packages/*']);

  await ctx.pushReleaseBranch(repoRoot, '9.0.0');
  await ctx.run(repoRoot);

  const text = await readFile(join(repoRoot, 'packages/client/package.json'), 'utf8');

  expect(JSON.parse(text)).toStrictEqual({
    name: '@kite/client',
    version: '9.0.0-next.1234',
    publishConfig: { tag: 'next' },
    dependencies: { '@kite/api': '9.0.0-next.1234' },
  });
});

test.each(['!packages/api', '!packages/api/**'])(
  'it leaves out a package that the workspaces list excludes with %s',
  async (exclusion) => {
    const ctx = await setupTest();
    const repoRoot = await ctx.createRepo(['packages/*', exclusion]);

    await ctx.pushReleaseBranch(repoRoot, '9.0.0');

    const next = await ctx.run(repoRoot);

    expect(next).toStrictEqual([
      {
        folder: 'packages/client',
        name: '@kite/client',
        version: '9.0.0-next.1234',
        manifest: {
          name: '@kite/client',
          version: '9.0.0-next.1234',
          publishConfig: { tag: 'next' },
          dependencies: { '@kite/api': 'workspace:*' },
        },
      },
    ]);
  },
);

test('it changes nothing when origin has no release branch', async () => {
  const ctx = await setupTest();
  const repoRoot = await ctx.createRepo(['packages/*']);
  const next = await ctx.run(repoRoot);

  expect(next).toStrictEqual([]);
});

test('it fails when origin cannot be read', async () => {
  const ctx = await setupTest();
  const repoRoot = await ctx.createRepo(['packages/*']);

  await ctx.breakOrigin(repoRoot);

  expect(ctx.run(repoRoot)).rejects.toThrowWithMessage(Error, /git ls-remote failed/u);
});
