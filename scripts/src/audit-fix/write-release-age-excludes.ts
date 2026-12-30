import type { FileSystem } from '../ci/file-system.ts';
import { buildBunfigWithExcludes } from './build-bunfig-with-excludes.ts';
import { buildBunfigWithoutExpiredExcludes } from './build-bunfig-without-expired-excludes.ts';
import type { ReleaseAgeExclude } from './types.ts';

export interface BunfigTarget {
  readonly fileSystem: Pick<FileSystem, 'readText' | 'writeText' | 'probePath'>;
  readonly bunfigPath: string;
}

// Drops the audit-fix excludes that aged past the gate, adds or extends the given ones, and
// returns the names it dropped that no given exclude keeps.
export async function writeReleaseAgeExcludes(
  target: BunfigTarget,
  excludes: readonly ReleaseAgeExclude[],
  today: string,
): Promise<readonly string[]> {
  if (!(await target.fileSystem.probePath(target.bunfigPath))) {
    return [];
  }

  const bunfig = await target.fileSystem.readText(target.bunfigPath);

  const pruned = buildBunfigWithoutExpiredExcludes(bunfig, today);

  const next =
    excludes.length > 0 ? buildBunfigWithExcludes(pruned.bunfig, excludes) : pruned.bunfig;

  if (next !== bunfig) {
    await target.fileSystem.writeText(target.bunfigPath, next);
  }

  return pruned.removed.filter((name) => !excludes.some((exclude) => exclude.name === name));
}
