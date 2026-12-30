import type { LockfileRegistryPackage } from '../../../packages/chex/src/dependency-gates/parse-lockfile-registry-names.ts';
import type { PackageReleases, ReleaseAgeExclude } from './types.ts';

// bunfig.toml excludes a whole package from the gate, so bun can lock a young release of it other
// than the one the exclude names; each such release, or one with no publish time, is returned.
interface UnlistedYoungReleaseSources {
  readonly locked: readonly LockfileRegistryPackage[];
  readonly excludes: readonly ReleaseAgeExclude[];
  readonly releases: ReadonlyMap<string, PackageReleases>;
  readonly gateSeconds: number;
  readonly nowMs: number;
}

export function collectUnlistedYoungReleases(
  sources: UnlistedYoungReleaseSources,
): LockfileRegistryPackage[] {
  return sources.locked.filter((entry) => {
    const exclude = sources.excludes.find((candidate) => candidate.name === entry.name);

    if (exclude?.kind !== 'dependency' || exclude.version === entry.version) {
      return false;
    }

    const publishedAt = sources.releases.get(entry.name)?.publishedAt[entry.version];

    return (
      publishedAt === undefined ||
      sources.nowMs - Date.parse(publishedAt) < sources.gateSeconds * 1000
    );
  });
}
