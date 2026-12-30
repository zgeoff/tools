import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import type { PackageReleases } from './types.ts';

const registryURL = 'https://registry.npmjs.org';

export async function readPackageReleases(name: string): Promise<PackageReleases | undefined> {
  const response = await fetch(`${registryURL}/${name.replace('/', '%2f')}`);

  if (!response.ok) {
    return undefined;
  }

  const manifest: unknown = await response.json();

  const fields = isRecord(manifest) ? manifest : {};
  const versions = fields['versions'];
  const entries = isRecord(versions) ? Object.entries(versions) : [];

  return {
    versions: entries.map(([version]) => version),
    deprecated: entries
      .filter(([, release]) => isRecord(release) && typeof release['deprecated'] === 'string')
      .map(([version]) => version),
    distTags: toStringRecord(fields['dist-tags']),
    publishedAt: toStringRecord(fields['time']),
  };
}

function toStringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}
