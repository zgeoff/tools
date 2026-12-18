// Reads a number, with or without a leading `#`, or a PR's URL, as gh does. A branch name or no
// target gives undefined.
export function findPrNumber(target: string | undefined): number | undefined {
  const digits =
    /^(?:#?(?<bare>\d+)|https?:\/\/[^/]+\/[^/]+\/[^/]+\/pull\/(?<number>\d+)(?:[/?#].*)?)$/u.exec(
      target ?? '',
    );

  if (digits === null) {
    return undefined;
  }

  return Number(digits.groups?.['bare'] ?? digits.groups?.['number']);
}
