import { parseCheckResults } from '../checks/parse-check-results.ts';
import type { CheckResults } from '../checks/types.ts';

// Returns the results in the file that read-needs wrote, checked again, or undefined when the file
// is missing or no longer fits the shape.
export async function readResultsFile(
  path: string,
  readText: (path: string) => Promise<string>,
): Promise<CheckResults | undefined> {
  if (path === '') {
    return undefined;
  }

  try {
    const text = await readText(path);

    const parsed: unknown = JSON.parse(text);

    return parseCheckResults(parsed);
  } catch {
    return undefined;
  }
}
