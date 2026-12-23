import { collectLineEdits } from './collect-line-edits.ts';
import type { LineEdit } from './collect-line-edits.ts';

export interface Patch {
  // As GitHub sends it: from the first @@, with no newline at the end. Empty when nothing differs.
  readonly text: string;
  readonly additions: number;
  readonly deletions: number;
}

const contextLines = 3;

export function buildPatch(before: string, after: string): Patch {
  const edits = collectLineEdits(toLines(before), toLines(after));
  const changed = edits.flatMap((edit, index) => (edit.type === ' ' ? [] : [index]));
  const hunks: { from: number; to: number }[] = [];

  for (const index of changed) {
    const last = hunks.at(-1);
    const from = Math.max(0, index - contextLines);
    const to = Math.min(edits.length, index + contextLines + 1);

    if (last !== undefined && from <= last.to) {
      last.to = to;
    } else {
      hunks.push({ from, to });
    }
  }

  return {
    text: hunks.map((hunk) => formatHunk(edits, hunk.from, hunk.to)).join('\n'),
    additions: edits.filter((edit) => edit.type === '+').length,
    deletions: edits.filter((edit) => edit.type === '-').length,
  };
}

function toLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];
}

function formatHunk(edits: readonly LineEdit[], from: number, to: number): string {
  const lead = edits.slice(0, from);
  const body = edits.slice(from, to);
  const oldRange = formatRange(lead, body, '+');
  const newRange = formatRange(lead, body, '-');

  const lines = body.flatMap((edit) =>
    edit.line.endsWith('\n')
      ? [`${edit.type}${edit.line.slice(0, -1)}`]
      : [`${edit.type}${edit.line}`, String.raw`\ No newline at end of file`],
  );

  return [`@@ -${oldRange} +${newRange} @@`, ...lines].join('\n');
}

// One side of a hunk header: the edits that the other side alone has are not in it.
function formatRange(
  lead: readonly LineEdit[],
  body: readonly LineEdit[],
  otherSide: '-' | '+',
): string {
  const count = body.filter((edit) => edit.type !== otherSide).length;
  const before = lead.filter((edit) => edit.type !== otherSide).length;

  // An empty side names the line before the hunk, and a single line has no count.
  const start = count === 0 ? before : before + 1;

  return count === 1 ? String(start) : `${start},${count}`;
}
