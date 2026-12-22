import { closeSync, lstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';

// ShellCheck refuses zsh. env takes options and assignments before the shell's name.
const shellShebang =
  /^#![ \t]*(?:\S*\/)?(?:env[ \t]+(?:(?:-S[ \t]*|-[uC][ \t]+\S+[ \t]+|-\S+[ \t]+|\w+=\S*[ \t]+))*(?:\S*\/)?)?(?:sh|bash|dash|ksh)(?=\s|$)/u;

export function readShellScripts(cwd: string, paths: readonly string[]): string[] {
  return paths.filter((path) => {
    const name = path.toLowerCase();

    if (name.endsWith('.sh')) {
      return true;
    }

    // A template can open with a shebang and hold syntax no shell parses until it is rendered.
    return !name.endsWith('.tmpl') && shellShebang.test(readHead(join(cwd, path)));
  });
}

// The most of a shebang line that Linux reads.
const headBytes = 256;

function readHead(path: string): string {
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
