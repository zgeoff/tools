import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import type { PackageReleases } from './types.ts';

const registryURL = 'https://registry.npmjs.org';

// Returns undefined when the registry has no manifest for the package.
export async function readPackageReleases(name: string): Promise<PackageReleases | undefined> {
  const response = await fetch(`${registryURL}/${name.replace('/', '%2f')}`);

  if (!response.ok) {
    return undefined;
  }

  const manifest: unknown = await response.json();

  const versions = isRecord(manifest) ? manifest['versions'] : undefined;
  const time = isRecord(manifest) ? manifest['time'] : undefined;

  return {
    versions: isRecord(versions) ? Object.keys(versions) : [],
    publishedAt: isRecord(time)
      ? Object.fromEntries(
          Object.entries(time).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        )
      : {},
  };
}
