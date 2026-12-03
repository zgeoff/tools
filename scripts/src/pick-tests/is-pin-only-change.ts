// True when the two versions of a workflow file differ in nothing but the commits of such pins.
export function isPinOnlyChange(before: string, after: string): boolean {
  return normalizePins(before) === normalizePins(after);
}

// A pin is a `uses:` line that names a reusable workflow of zgeoff/tools at a commit. The line must
// start with the key, so the same text in an env value or another owner's path is no pin.
const pinPattern = /^(?<pin>[ \t]*(?:-[ \t]+)?uses:[ \t]*zgeoff\/tools\/[^@\s]+@)[0-9a-f]{40}/u;

// A line that opens a block scalar ends in `|` or `>`, with optional indicators and a comment.
const blockScalarPattern = /(?:^|[ \t:-])[|>][+\-0-9]*[ \t]*(?:#.*)?$/u;

// The lines of a block scalar are text, even when one reads like a pin, so they stay as they are.
function normalizePins(text: string): string {
  let scalarKeyIndent: number | undefined;

  return text
    .split('\n')
    .map((line) => {
      if (scalarKeyIndent !== undefined) {
        if (line.trim() === '' || countIndent(line) > scalarKeyIndent) {
          return line;
        }

        scalarKeyIndent = undefined;
      }

      if (blockScalarPattern.test(line)) {
        scalarKeyIndent = countKeyIndent(line);

        return line;
      }

      return line.replace(pinPattern, '$<pin>PIN');
    })
    .join('\n');
}

function countIndent(line: string): number {
  return line.length - line.trimStart().length;
}

const keyPrefixPattern = /^[ \t]*(?:-[ \t]+)*/u;

// The column of the key that a block scalar belongs to, which the scalar's lines must pass.
function countKeyIndent(line: string): number {
  const prefix = keyPrefixPattern.exec(line)?.[0] ?? '';
  const rest = line.slice(prefix.length);

  return /^[|>]/u.test(rest) ? countIndent(line) : prefix.length;
}
