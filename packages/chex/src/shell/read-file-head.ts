import { closeSync, lstatSync, openSync, readSync } from 'node:fs';

// The most of a shebang line that Linux reads.
const headBytes = 256;

// The start of a regular file, or an empty string for a folder, a link or a missing path.
export function readFileHead(path: string): string {
  if (lstatSync(path, { throwIfNoEntry: false })?.isFile() !== true) {
    return '';
  }

  const head = Buffer.alloc(headBytes);
  const file = openSync(path, 'r');

  try {
    const length = readSync(file, head, 0, headBytes, 0);

    return head.toString('utf8', 0, length);
  } finally {
    closeSync(file);
  }
}
