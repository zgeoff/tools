const pinPattern =
  /(?<![A-Za-z0-9._/-])zgeoff\/tools\/\.github\/workflows\/[^@\s]+@(?<commit>[0-9a-f]{40})/gu;

// A YAML comment starts at a hash that opens the line or follows whitespace.
const commentPattern = /(?:^|\s)#.*$/gmu;

// The commits that the zgeoff/tools workflow calls in the texts pin, with comments left out.
export function collectToolsPins(texts: readonly string[]): string[] {
  const commits = new Set<string>();

  for (const text of texts) {
    for (const match of text.replaceAll(commentPattern, '').matchAll(pinPattern)) {
      const commit = match.groups?.['commit'];

      if (commit !== undefined) {
        commits.add(commit);
      }
    }
  }

  return [...commits];
}
