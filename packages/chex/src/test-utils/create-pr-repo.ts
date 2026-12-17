import { appendFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createGitCommit, createGitOrigin, readGitEnv, runGit } from '@zgeoff/testing/git';
import type { GitEnv } from '@zgeoff/testing/git';

export interface PrRepo {
  readonly env: GitEnv;
  readonly work: string;
  readonly commit: (files: Record<string, string>) => Promise<string>;
  readonly pushBranch: (branch: string) => Promise<void>;
  readonly switchToNewBranch: (branch: string) => Promise<void>;
}

// Makes a work repo that links the node_modules folder, which gives it commitlint and the shared
// config, and whose origin is a bare repo, with main pushed and origin/HEAD set, as a clone
// of a GitHub repo has them.
export async function createPrRepo(home: string, nodeModules: string): Promise<PrRepo> {
  const env = readGitEnv(home);

  const origin = await createGitOrigin(env);

  const work = join(home, 'work');

  await runGit(home, env, ['init', '--quiet', '-b', 'main', work]);
  await runGit(work, env, ['remote', 'add', 'origin', origin.path]);
  await appendFile(join(work, '.git/info/exclude'), 'node_modules\n');
  await createGitCommit(work, env, { 'src/app.ts': 'export const a = 1;\n' });
  await runGit(work, env, ['push', '--quiet', 'origin', 'main']);
  await runGit(work, env, ['fetch', '--quiet', 'origin']);
  await runGit(work, env, ['remote', 'set-head', 'origin', 'main']);
  await symlink(nodeModules, join(work, 'node_modules'));

  return {
    env,
    work,
    commit: (files) => createGitCommit(work, env, files),
    pushBranch: async (branch) => {
      await runGit(work, env, ['push', '--quiet', 'origin', branch]);
    },
    switchToNewBranch: async (branch) => {
      await runGit(work, env, ['switch', '--quiet', '-c', branch]);
    },
  };
}
