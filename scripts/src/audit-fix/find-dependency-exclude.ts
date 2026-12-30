import { buildGateDate } from './build-gate-date.ts';
import type { PackageReleases, ReleaseAgeBlock, ReleaseAgeExclude } from './types.ts';

// Once the exclude lifts the gate, bun takes the dist-tag's version, or the newest version that
// matches the range, and prefers one that isn't deprecated.
export function findDependencyExclude(
  block: ReleaseAgeBlock,
  releases: PackageReleases,
): ReleaseAgeExclude | undefined {
  const matching = releases.versions
    .filter((candidate) => Bun.semver.satisfies(candidate, block.range))
    .toSorted((left, right) => Bun.semver.order(right, left));

  const version =
    releases.distTags[block.range] ??
    matching.find((candidate) => !releases.deprecated.includes(candidate)) ??
    matching.at(0);

  const publishedAt = version === undefined ? undefined : releases.publishedAt[version];

  if (version === undefined || publishedAt === undefined) {
    return undefined;
  }

  return {
    kind: 'dependency',
    name: block.name,
    version,
    range: block.range,
    publishedOn: publishedAt.slice(0, 10),
    agesPastGateOn: buildGateDate(publishedAt, block.gateSeconds),
  };
}
