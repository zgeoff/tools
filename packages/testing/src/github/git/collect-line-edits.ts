export interface LineEdit {
  readonly type: ' ' | '-' | '+';

  // With its newline, when it has one.
  readonly line: string;
}

// A shortest line edit script from one text to the other, removals before additions.
export function collectLineEdits(
  before: readonly string[],
  after: readonly string[],
): readonly LineEdit[] {
  const shortest = Math.min(before.length, after.length);
  let start = 0;

  while (start < shortest && before[start] === after[start]) {
    start++;
  }

  let end = 0;

  while (end < shortest - start && before.at(-1 - end) === after.at(-1 - end)) {
    end++;
  }

  return [
    ...before.slice(0, start).map((line) => toKept(line)),
    ...collectMiddleEdits(
      before.slice(start, before.length - end),
      after.slice(start, after.length - end),
    ),
    ...before.slice(before.length - end).map((line) => toKept(line)),
  ];
}

function toKept(line: string): LineEdit {
  return { type: ' ', line };
}

// The longest common subsequence of the parts that differ.
function collectMiddleEdits(
  before: readonly string[],
  after: readonly string[],
): readonly LineEdit[] {
  const width = after.length + 1;

  const common = new Uint32Array((before.length + 1) * width);

  const lengthAt = (row: number, column: number): number => common[row * width + column] ?? 0;

  for (let row = before.length - 1; row >= 0; row--) {
    for (let column = after.length - 1; column >= 0; column--) {
      common[row * width + column] =
        before[row] === after[column]
          ? lengthAt(row + 1, column + 1) + 1
          : Math.max(lengthAt(row + 1, column), lengthAt(row, column + 1));
    }
  }

  const edits: LineEdit[] = [];
  let row = 0;
  let column = 0;

  while (row < before.length || column < after.length) {
    const removed = before[row];
    const added = after[column];

    if (removed !== undefined && removed === added) {
      edits.push({ type: ' ', line: removed });

      row++;
      column++;
    } else if (
      removed !== undefined &&
      (added === undefined || lengthAt(row + 1, column) >= lengthAt(row, column + 1))
    ) {
      edits.push({ type: '-', line: removed });

      row++;
    } else {
      edits.push({ type: '+', line: added ?? '' });

      column++;
    }
  }

  return edits;
}
