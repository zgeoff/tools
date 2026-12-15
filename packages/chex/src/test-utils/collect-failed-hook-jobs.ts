// lefthook 2.3 ends its output with a summary: a header at column 0, such as `✗ 1 failed · 12ms`,
// then one indented line per job, such as `  ✗ chex-lint · 549ms` for a failed job. Job output
// above the summary can hold the same marks, so read only the lines after the last header.
export function collectFailedHookJobs(output: string): string[] {
  const headers = [...output.matchAll(/^[✓✗] \d+ (?:failed|passed)\b.*$/gmu)];
  const lastHeader = headers.at(-1);

  if (lastHeader === undefined) {
    return [];
  }

  const summary = output.slice(lastHeader.index + lastHeader[0].length);

  return [...summary.matchAll(/^[ \t]+✗[ \t]+(?<job>\S(?:.*?\S)?)[ \t]+·/gmu)].flatMap(
    (failure) => {
      const job = failure.groups?.['job'];

      return job === undefined ? [] : [job];
    },
  );
}
