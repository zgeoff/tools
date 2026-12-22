import { isRecord } from '../../../packages/std/src/guards/is-record.ts';

export interface OpenIssue {
  readonly number: number;
  readonly title: string;

  // The author's login, which gh prints as `app/<name>` for a GitHub App.
  readonly author: string;
}

// Reads the list that `gh issue list --json number,title,author` prints, or null when the value is
// not one.
export function parseOpenIssues(value: unknown): OpenIssue[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const issues: OpenIssue[] = [];

  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item['number'] !== 'number' ||
      typeof item['title'] !== 'string' ||
      !isRecord(item['author']) ||
      typeof item['author']['login'] !== 'string'
    ) {
      return null;
    }

    issues.push({
      number: item['number'],
      title: item['title'],
      author: item['author']['login'],
    });
  }

  return issues;
}
