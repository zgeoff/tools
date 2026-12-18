// commitlint's header-max-length allows 72 characters, and a squash merge makes the title the
// commit subject.
const maxSubjectLength = 72;

// The number of a PR that is not known yet, with room for four digits.
const reservedNumber = 9999;

// The text a squash merge adds after the title.
export function buildSquashSuffix(prNumber: number | undefined): string {
  return ` (#${prNumber ?? reservedNumber})`;
}

// Explains why a title that commitlint accepts alone is too long once the suffix follows it. The
// title length counts UTF-16 units, as commitlint does.
export function buildSquashLengthError(titleLength: number, prNumber: number | undefined): string {
  const suffix = buildSquashSuffix(prNumber);
  const keep = `keep the title to ${maxSubjectLength - suffix.length} or fewer`;

  return prNumber === undefined
    ? `the title is ${titleLength} characters, and a squash merge adds " (#<number>)" for the PR's number, which takes ${suffix.length} characters when the number has 4 digits and makes ${titleLength + suffix.length}; ${keep}`
    : `the title is ${titleLength} characters, and a squash merge adds "${suffix}", which makes ${titleLength + suffix.length}; ${keep}`;
}
