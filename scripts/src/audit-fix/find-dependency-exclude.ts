import type { ReleaseAgeExclude } from './build-bunfig-with-excludes.ts';
import { buildDateAfter } from './build-date-after.ts';
import type { PackageReleases, ReleaseAgeBlock } from './types.ts';

const secondsPerDay = 86_400;

// Bun takes the newest version that matches the range, once the exclude lifts the gate from it.
export function findDependencyExclude(
  block: ReleaseAgeBlock,
  releases: PackageReleases,
): ReleaseAgeExclude | undefined {
  const version = releases.versions
    .filter((candidate) => Bun.semver.satisfies(candidate, block.range))
    .toSorted((left, right) => Bun.semver.order(right, left))
    .at(0);

  const publishedAt = version === undefined ? undefined : releases.publishedAt[version];

  if (version === undefined || publishedAt === undefined) {
    return undefined;
  }

  const publishedOn = publishedAt.slice(0, 10);

  return {
    kind: 'dependency',
    name: block.name,
    version,
    range: block.range,
    publishedOn,
    agesPastGateOn: buildDateAfter(publishedOn, Math.ceil(block.gateSeconds / secondsPerDay)),
  };
}
