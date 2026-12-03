// The repos a dispatch names, from its comma-separated input. An empty input names none, which
// means every repo.
export function parseRepoSubset(text: string): string[] {
  return text
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}
