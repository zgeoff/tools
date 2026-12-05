import { join } from 'node:path';
import { findMember } from '../workflows/find-member.ts';

const chexConfigPath = 'chex.config.ts';

// The default export of chex.config.ts at the repo root. Only an import resolves a config that
// computes its lists, so this reads the working tree.
export async function readChexConfig(repoRoot: string): Promise<unknown> {
  const path = join(repoRoot, chexConfigPath);

  if (!(await Bun.file(path).exists())) {
    throw new Error(`no ${chexConfigPath} at the repo root; add one to run the check`);
  }

  const loaded: unknown = await import(path);

  return findMember(loaded, 'default');
}
