// The number of the PR that an edit names, as a number with an optional leading `#`, or as the PR's URL. A branch name or no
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
