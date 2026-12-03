const quotedString = /"(?<double>[^"]+)"|'(?<single>[^']+)'/gu;

export function parseExcludeNames(listBody: string): string[] {
  return [...listBody.matchAll(quotedString)].map(
    (match) => match.groups?.['double'] ?? match.groups?.['single'] ?? '',
  );
}
