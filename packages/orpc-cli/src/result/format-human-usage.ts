import type { UsageResult } from '../types.ts';

// Each issue on a line, as `--<flag>: <message>` with the place inside the flag's value after the
// flag, or the message alone for a result with no issue.
export function formatHumanUsage(usage: UsageResult): string {
  if (usage.issues === undefined || usage.issues.length === 0) {
    return usage.message;
  }

  return usage.issues
    .map((issue) => {
      const path =
        issue.path === undefined || issue.path.length === 0 ? undefined : issue.path.join('.');

      const flag = issue.flag === undefined ? undefined : `--${issue.flag}`;

      const place =
        flag !== undefined && path !== undefined ? `${flag} at ${path}` : (flag ?? path);

      return place === undefined ? issue.message : `${place}: ${issue.message}`;
    })
    .join('\n');
}
