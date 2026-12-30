import type { LockfileRegistryPackage } from '../../../packages/chex/src/dependency-gates/parse-lockfile-registry-names.ts';
import type { FixedPackage, PackageReleases, ReleaseAgeExclude } from './types.ts';

// bunfig.toml excludes a whole package from the gate, so bun can lock a young release of it other
// than one an exclude names or the fix plan updates to; each such release, or one with no publish
// time, is returned.
interface UnlistedYoungReleaseSources {
  readonly locked: readonly LockfileRegistryPackage[];
  readonly excludes: readonly ReleaseAgeExclude[];
  readonly fixes: readonly FixedPackage[];
  readonly releases: ReadonlyMap<string, PackageReleases>;
  readonly gateSeconds: number;
  readonly nowMs: number;
}

export function collectUnlistedYoungReleases(
  sources: UnlistedYoungReleaseSources,
): LockfileRegistryPackage[] {
  return sources.locked.filter((entry) => {
    const isDependency = sources.excludes.some(
      (exclude) => exclude.kind === 'dependency' && exclude.name === entry.name,
    );

    const isListed =
      sources.excludes.some(
        (exclude) =>
          exclude.kind !== 'first-party' &&
          exclude.name === entry.name &&
          exclude.version === entry.version,
      ) || sources.fixes.some((fix) => fix.name === entry.name && fix.to === entry.version);

    if (!isDependency || isListed) {
      return false;
    }

    const publishedAt = sources.releases.get(entry.name)?.publishedAt[entry.version];

    return (
      publishedAt === undefined ||
      sources.nowMs - Date.parse(publishedAt) < sources.gateSeconds * 1000
    );
  });
}
