// True when two versions of a file differ in nothing but the text that a capture group of a pattern
// matched in both. A version that a pattern no longer matches, or matches in another place, differs.
export function isImagePinChange(
  before: string,
  after: string,
  patterns: readonly string[],
): boolean {
  if (before === after) {
    return false;
  }

  const fixedBefore = collectFixedText(before, patterns);
  const fixedAfter = collectFixedText(after, patterns);

  return (
    fixedBefore.length === fixedAfter.length &&
    fixedBefore.every((part, index) => part === fixedAfter[index])
  );
}

// The pieces of the text around the captured groups, in order.
function collectFixedText(text: string, patterns: readonly string[]): string[] {
  const spans = patterns
    .flatMap((pattern) => [...text.matchAll(new RegExp(pattern, 'dgmu'))])
    .flatMap((match) => (match.indices ?? []).slice(1))
    .filter((span) => span !== undefined)
    .toSorted(([first], [second]) => first - second);

  const parts: string[] = [];
  let end = 0;

  for (const [from, to] of spans) {
    // A group inside an earlier group adds no text of its own.
    if (from >= end) {
      parts.push(text.slice(end, from));

      end = to;
    }
  }

  return [...parts, text.slice(end)];
}
