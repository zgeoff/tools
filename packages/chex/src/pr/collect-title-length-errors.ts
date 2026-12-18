// commitlint's header-max-length allows 72 characters, and a squash merge makes the title the
// commit subject.
const maxSubjectLength = 72;

// The number of a PR that is not known yet, with room for four digits.
const reservedNumber = 9999;

// Returns the error for a title that fits commitlint but not the squash commit subject, which is the
// title plus ` (#<number>)`. A title that commitlint already refuses gets no error here, so the
// title is never reported twice. Characters count as code points, as git counts them.
export function collectTitleLengthErrors(
  title: string,
  prNumber: number | undefined,
): readonly string[] {
  const titleLength = [...title].length;

  if (titleLength > maxSubjectLength) {
    return [];
  }

  const suffix = ` (#${prNumber ?? reservedNumber})`;
  const subjectLength = titleLength + suffix.length;

  if (subjectLength <= maxSubjectLength) {
    return [];
  }

  const keep = `keep the title to ${maxSubjectLength - suffix.length} or fewer`;

  return prNumber === undefined
    ? [
        `the title is ${titleLength} characters, and a squash merge adds " (#<number>)" for the PR's number, which takes ${suffix.length} characters when the number has 4 digits and makes ${subjectLength}; ${keep}`,
      ]
    : [
        `the title is ${titleLength} characters, and a squash merge adds "${suffix}", which makes ${subjectLength}; ${keep}`,
      ];
}
