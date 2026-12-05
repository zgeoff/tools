import { realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { collectLintPaths } from './collect-lint-paths.ts';
import { parseFilterArgs } from './parse-filter-args.ts';
import type { CIOnlyCheck } from './pick-ci-only-verdict.ts';
import { probeWorkspaceMember } from './probe-workspace-member.ts';
import { readWorkspaceMembers } from './read-workspace-members.ts';

export interface ScopeFacts {
  readonly isInPackage: boolean;
  readonly isScoped: boolean;

  // The folder of each package a typecheck filter names, in the order of the filters.
  readonly filterFolders: readonly string[];
}

export interface ScopeRequest {
  readonly check: CIOnlyCheck;
  readonly extraArgs: readonly string[];

  // The folder of the package.json that holds the script, where bun run starts it.
  readonly scriptFolder: string;
}

// Reads what the script's folder and the caller's arguments say about the run's scope. A scope
// counts only when chex can prove it: a path that exists inside the script's folder, and a filter
// that is the exact name of a workspace package. Anything else is no scope.
export function readScope(request: Readonly<ScopeRequest>): ScopeFacts {
  const none = { isInPackage: probeWorkspaceMember(request.scriptFolder), isScoped: false };

  if (none.isInPackage) {
    return { ...none, filterFolders: [] };
  }

  if (request.check === 'lint') {
    const paths = collectLintPaths(request.extraArgs);

    return {
      ...none,
      isScoped: paths.length > 0 && paths.every((path) => probeInside(request.scriptFolder, path)),
      filterFolders: [],
    };
  }

  const parsed = parseFilterArgs(request.extraArgs);
  const members = readWorkspaceMembers(request.scriptFolder);

  if (parsed === null || parsed.filters.length === 0 || members === null) {
    return { ...none, filterFolders: [] };
  }

  const matched = parsed.filters.map((filter) => members.find((member) => member.name === filter));
  const folders = matched.flatMap((member) => (member === undefined ? [] : [member.folder]));

  return folders.length === matched.length
    ? { ...none, isScoped: true, filterFolders: folders }
    : { ...none, filterFolders: [] };
}

// True when the path exists and sits strictly inside the folder.
function probeInside(folder: string, path: string): boolean {
  try {
    const inside = relative(realpathSync(folder), realpathSync(resolve(folder, path)));

    return inside !== '' && !inside.startsWith('..') && !isAbsolute(inside);
  } catch {
    return false;
  }
}
