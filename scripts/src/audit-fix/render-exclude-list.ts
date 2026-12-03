// oxfmt prints a list with no comments on one line when it fits in its print width, and one entry
// per line with trailing commas otherwise, so a list written this way passes `format:check`.
const printWidth = 100;

export function renderExcludeList(names: readonly string[]): string {
  const oneLine = `minimumReleaseAgeExcludes = [${names.map((name) => `"${name}"`).join(', ')}]`;

  if (oneLine.length <= printWidth) {
    return oneLine;
  }

  return `minimumReleaseAgeExcludes = [\n${names.map((name) => `  "${name}",\n`).join('')}]`;
}

export function hasListComment(list: string): boolean {
  return list.includes('#');
}
