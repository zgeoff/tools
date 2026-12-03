import { parseTextRecord } from './parse-text-record.ts';

export interface ReleaseTag {
  readonly tag: string;

  // The commit the tag names.
  readonly commit: string;
}

// release-please sets sha and tag_name for a release at the root, and <path>--sha and
// <path>--tag_name for each released path. Returns null for text that is no JSON object of text
// values.
export function parseReleaseTags(releaseOutputsText: string): ReleaseTag[] | null {
  const outputs = parseTextRecord(releaseOutputsText);

  if (outputs === null) {
    return null;
  }

  return Object.entries(outputs)
    .filter(([key]) => key === 'sha' || key.endsWith('--sha'))
    .map(([key, commit]) => ({
      tag: outputs[`${key.slice(0, -'sha'.length)}tag_name`] ?? 'an unnamed tag',
      commit,
    }));
}
