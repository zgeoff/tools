import { join } from 'node:path';
import { collectAncestorFolders } from './collect-ancestor-folders.ts';
import { readCommitlintPath } from './read-commitlint-path.ts';

export type CommitlintLookup =
  | { readonly kind: 'found'; readonly commitlint: string; readonly config: string }
  | { readonly kind: 'missing'; readonly reason: string };

// Finds the commitlint binary and the shared config that the repo installs. A repo that lacks
// either gets a reason to print.
export async function readCommitlint(
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<CommitlintLookup> {
  const commitlint = readCommitlintPath(cwd, env);

  if (commitlint === null) {
    return {
      kind: 'missing',
      reason:
        'the repo does not install commitlint; add @commitlint/cli and @zgeoff/commitlint-config as devDependencies to run it',
    };
  }

  if (!(await probeConfigInstalled(cwd))) {
    return {
      kind: 'missing',
      reason:
        'the repo does not install @zgeoff/commitlint-config; add it as a devDependency to run it',
    };
  }

  // An installed package that still fails to resolve, such as one whose export names a missing
  // file, is broken, so it throws here rather than skip.
  return { kind: 'found', commitlint, config: Bun.resolveSync('@zgeoff/commitlint-config', cwd) };
}

// Bun's resolver throws the same error for a package that is absent and for one it cannot read, so
// the check looks for the package's package.json in each node_modules that resolution walks.
async function probeConfigInstalled(cwd: string): Promise<boolean> {
  const found = await Promise.all(
    collectAncestorFolders(cwd).map((folder) =>
      Bun.file(join(folder, 'node_modules/@zgeoff/commitlint-config/package.json')).exists(),
    ),
  );

  return found.includes(true);
}
