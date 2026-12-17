import { join } from 'node:path';
import { collectAncestorFolders } from './collect-ancestor-folders.ts';

// The commitlint binary that the repo installs, looked up from any folder inside it, or else the
// one on the PATH. Null when there is neither.
export function readCommitlintPath(
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): string | null {
  const binFolders = collectAncestorFolders(cwd).map((folder) => join(folder, 'node_modules/.bin'));

  return Bun.which('commitlint', { PATH: [...binFolders, env['PATH'] ?? ''].join(':') });
}
