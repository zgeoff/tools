import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isRecord } from '@zgeoff/std';

export interface WorkspaceMember {
  readonly name: string;
  readonly folder: string;
}

// Returns the packages that the package.json in a folder lists under workspaces, or null when it
// has none or cannot be read.
export function readWorkspaceMembers(folder: string): WorkspaceMember[] | null {
  const manifest = readManifest(join(folder, 'package.json'));
  const workspaces = manifest === null ? undefined : manifest['workspaces'];
  const patterns = isRecord(workspaces) ? workspaces['packages'] : workspaces;

  if (!Array.isArray(patterns) || !patterns.every((pattern) => typeof pattern === 'string')) {
    return null;
  }

  const excluded = patterns
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => new Bun.Glob(trimPattern(pattern.slice(1))));

  const members: WorkspaceMember[] = [];

  for (const pattern of patterns.filter((entry) => !entry.startsWith('!'))) {
    const glob = new Bun.Glob(`${trimPattern(pattern)}/package.json`);

    for (const file of glob.scanSync({ cwd: folder, onlyFiles: true })) {
      const memberPath = dirname(file);
      const name = readManifest(join(folder, file))?.['name'];

      if (
        typeof name === 'string' &&
        !excluded.some((excludedGlob) => excludedGlob.match(memberPath))
      ) {
        members.push({ name, folder: resolve(folder, memberPath) });
      }
    }
  }

  return members;
}

function readManifest(path: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));

    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function trimPattern(pattern: string): string {
  return pattern.replace(/^\.\//u, '').replace(/\/+$/u, '');
}
