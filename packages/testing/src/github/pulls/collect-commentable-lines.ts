import type { DiffSide } from '../types.ts';

// The line numbers of each side that the hunks of a patch hold.
export function collectCommentableLines(patch: string): Record<DiffSide, ReadonlySet<number>> {
  const left = new Set<number>();
  const right = new Set<number>();

  let oldLine = 0;
  let newLine = 0;

  for (const line of patch.split('\n')) {
    const hunk = /^@@ -(?<old>\d+)(?:,\d+)? \+(?<new>\d+)/u.exec(line)?.groups;

    if (hunk !== undefined) {
      oldLine = Number(hunk['old']);
      newLine = Number(hunk['new']);
    } else if (oldLine > 0 || newLine > 0) {
      const [mark] = line;

      if (mark === '-' || mark === ' ') {
        left.add(oldLine);

        oldLine += 1;
      }

      if (mark === '+' || mark === ' ') {
        right.add(newLine);

        newLine += 1;
      }
    }
  }

  return { LEFT: left, RIGHT: right };
}
