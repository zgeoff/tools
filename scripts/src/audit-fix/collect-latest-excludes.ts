import type { ReleaseAgeExclude } from './types.ts';

// bunfig.toml excludes a package by name, so of two excludes of one package the list keeps the
// date of the release that ages past the gate last; a first-party exclude never expires.
export function collectLatestExcludes(excludes: readonly ReleaseAgeExclude[]): ReleaseAgeExclude[] {
  const latest = new Map<string, ReleaseAgeExclude>();

  for (const exclude of excludes) {
    const kept = latest.get(exclude.name);

    if (
      kept === undefined ||
      exclude.kind === 'first-party' ||
      (kept.kind !== 'first-party' && exclude.agesPastGateOn > kept.agesPastGateOn)
    ) {
      latest.set(exclude.name, exclude);
    }
  }

  return [...latest.values()];
}
