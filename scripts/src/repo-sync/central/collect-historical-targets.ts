// The target of each file in the diffs of a manifest's history, which `git log -p` prints. A target
// that any earlier manifest listed shows its line in some diff, so the list can hold more than the
// retired targets, and never fewer.
export function collectHistoricalTargets(logText: string): string[] {
  const targets = new Set<string>();

  for (const match of logText.matchAll(/^[ +-]\s*"target": "(?<target>[^"]+)"/gmu)) {
    const target = match.groups?.['target'];

    if (target !== undefined) {
      targets.add(target);
    }
  }

  return [...targets].toSorted();
}
