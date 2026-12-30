import type { ReleaseAgeBlock } from './types.ts';

// Bun 1.5.0 prints this line on stderr for each range the gate leaves with no version.
const blockLine =
  /No version matching "(?<range>[^"]+)" found for specifier "(?<name>[^"]+)" \(blocked by minimum-release-age: (?<seconds>\d+) seconds\)/gu;

export function parseReleaseAgeBlocks(stderr: string): ReleaseAgeBlock[] {
  const blocks: ReleaseAgeBlock[] = [];

  for (const match of stderr.matchAll(blockLine)) {
    const name = match.groups?.['name'] ?? '';
    const range = match.groups?.['range'] ?? '';

    if (!blocks.some((block) => block.name === name && block.range === range)) {
      blocks.push({ name, range, gateSeconds: Number(match.groups?.['seconds']) });
    }
  }

  return blocks;
}
