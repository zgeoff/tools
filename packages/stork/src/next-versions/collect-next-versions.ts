import { isRecord } from '@zgeoff/std';
import type { NextPackage, WorkspacePackage } from './types.ts';

export interface NextVersionsInput {
  // The package paths of release-please-config.json, such as `.` and `packages/gateway`.
  readonly componentPaths: readonly string[];

  // .release-please-manifest.json on main, and on the release PR's branch.
  readonly mainVersions: unknown;
  readonly branchVersions: unknown;
  readonly packages: readonly WorkspacePackage[];
  readonly runNumber: number;
}

// A sibling dependency is pinned to the sibling's next version, because `bun pm pack` fills a
// `workspace:` range from bun.lock, which still holds main's versions.
export function collectNextVersions(input: NextVersionsInput): NextPackage[] {
  const versions = new Map<string, string>();

  for (const workspacePackage of input.packages) {
    const name = workspacePackage.manifest['name'];
    const path = findComponentPath(input.componentPaths, workspacePackage.folder);

    if (
      typeof name !== 'string' ||
      workspacePackage.manifest['private'] === true ||
      path === undefined
    ) {
      continue;
    }

    const mainVersion = pickComponentVersion(input.mainVersions, path);
    const branchVersion = pickComponentVersion(input.branchVersions, path);
    const version = pickNextVersion(mainVersion, branchVersion, input.runNumber);

    if (version !== undefined) {
      versions.set(name, version);
    }
  }

  return input.packages.flatMap((workspacePackage) => {
    const name = workspacePackage.manifest['name'];
    const version = typeof name === 'string' ? versions.get(name) : undefined;

    if (typeof name !== 'string' || version === undefined) {
      return [];
    }

    return [
      {
        folder: workspacePackage.folder,
        name,
        version,
        manifest: buildNextManifest(workspacePackage.manifest, version, versions),
      },
    ];
  });
}

// The longest component path that holds the folder, so `packages/gateway` wins over `.`.
function findComponentPath(paths: readonly string[], folder: string): string | undefined {
  const holding = paths.filter(
    (path) => path === '.' || folder === path || folder.startsWith(`${path}/`),
  );

  return holding.toSorted((left, right) => right.length - left.length)[0];
}

const plainVersion = /^\d+\.\d+\.\d+$/u;

function pickComponentVersion(versions: unknown, path: string): string | undefined {
  const version = isRecord(versions) ? versions[path] : undefined;

  return typeof version === 'string' && plainVersion.test(version) ? version : undefined;
}

// A release is pending only when the release PR's version is above main's, so a release branch
// that outlived its merge never yields a build that sorts below the release.
function pickNextVersion(
  mainVersion: string | undefined,
  branchVersion: string | undefined,
  runNumber: number,
): string | undefined {
  if (
    mainVersion === undefined ||
    branchVersion === undefined ||
    Bun.semver.order(branchVersion, mainVersion) !== 1
  ) {
    return undefined;
  }

  return `${branchVersion}-next.${runNumber}`;
}

const dependencyFields = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const;

// npm takes a `tag` or `publishConfig.tag` in package.json over `--tag`, so the next manifest
// drops the first and sets the second to `next`, and a next build can never move another tag.
function buildNextManifest(
  manifest: Readonly<Record<string, unknown>>,
  version: string,
  versions: ReadonlyMap<string, string>,
): Record<string, unknown> {
  const publishConfig = isRecord(manifest['publishConfig']) ? manifest['publishConfig'] : {};

  const next: Record<string, unknown> = {
    ...manifest,
    version,
    publishConfig: { ...publishConfig, tag: 'next' },
  };

  delete next['tag'];

  for (const field of dependencyFields) {
    const dependencies = manifest[field];

    if (isRecord(dependencies)) {
      next[field] = Object.fromEntries(
        Object.entries(dependencies).map(([dependency, range]) => [
          dependency,
          pickNextRange(dependency, range, versions),
        ]),
      );
    }
  }

  return next;
}

// A `workspace:` range names its sibling by the key, or by an alias such as
// `workspace:@kite/api@*`, which becomes an `npm:` alias of the sibling's next version.
function pickNextRange(
  dependency: string,
  range: unknown,
  versions: ReadonlyMap<string, string>,
): unknown {
  if (typeof range !== 'string' || !range.startsWith('workspace:')) {
    return range;
  }

  const spec = range.slice('workspace:'.length);
  const aliasEnd = spec.lastIndexOf('@');
  const target = aliasEnd > 0 ? spec.slice(0, aliasEnd) : dependency;
  const version = versions.get(target);

  if (version === undefined) {
    return range;
  }

  return target === dependency ? version : `npm:${target}@${version}`;
}
