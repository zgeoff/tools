import type { ReleaseAgeBlock } from './types.ts';

// Bun 1.5.0 prints one of these lines on stderr for each range or dist-tag that the gate leaves
// with no version: a range of a dependency, a range of a peer dependency, or a dist-tag.
const blockLines = [
  /No version matching "(?<range>[^"]+)" found for (?:specifier|peer dependency) "(?<name>[^"]+)" \(blocked by minimum-release-age: (?<seconds>\d+) seconds\)/gu,
  /Package "(?<name>[^"]+)" with tag "(?<range>[^"]+)" not found \(all versions blocked by minimum-release-age: (?<seconds>\d+) seconds\)/gu,
];

export function parseReleaseAgeBlocks(stderr: string): ReleaseAgeBlock[] {
  const blocks: ReleaseAgeBlock[] = [];
  const matches: RegExpExecArray[] = [];

  for (const line of blockLines) {
    matches.push(...stderr.matchAll(line));
  }

  for (const match of matches) {
    const name = match.groups?.['name'] ?? '';
    const range = match.groups?.['range'] ?? '';

    if (!blocks.some((block) => block.name === name && block.range === range)) {
      blocks.push({ name, range, gateSeconds: Number(match.groups?.['seconds']) });
    }
  }

  return blocks;
}
