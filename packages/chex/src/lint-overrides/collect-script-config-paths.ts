import { posix } from 'node:path';
import { findLastEntry } from './find-last-entry.ts';
import { joinRawPath } from './join-raw-path.ts';
import type { JSONCNode } from './parse-jsonc-tree.ts';
import { parseShellCommands } from './parse-shell-commands.ts';
import type { ConfigReference } from './types.ts';

// The files that the scripts of a package.json pass to oxlint with `-c` or `--config`. A relative
// path counts against the folder of the package.json, and against the folder that an earlier `cd`
// of the script moved to.
export function collectScriptConfigPaths(path: string, root: JSONCNode): ConfigReference[] {
  return collectScripts(root).flatMap((script) => {
    const folders = { current: posix.dirname(path) };

    return parseShellCommands(script).flatMap((words) => collectCommandPaths(words, folders));
  });
}

function collectScripts(root: JSONCNode): string[] {
  const scripts =
    root.kind === 'object' ? findLastEntry(root.entries, 'scripts')?.value : undefined;

  return scripts?.kind === 'object'
    ? scripts.entries.flatMap((entry) => (entry.value.kind === 'literal' ? [entry.value.text] : []))
    : [];
}

interface Folders {
  current: string;
}

// Words that may stand before the program in a command: they run it, and add no `-c` of their own.
const launcherWords = new Set([
  'bun',
  'bunx',
  'command',
  'dlx',
  'env',
  'exec',
  'nohup',
  'npx',
  'pnpm',
  'run',
  'time',
  'x',
  'yarn',
]);

function collectCommandPaths(words: readonly string[], folders: Folders): ConfigReference[] {
  const start = words.findIndex((word) => !/^\w+=/u.test(word));
  const first = words[start];

  if (first === 'cd') {
    const target = words[start + 1];

    if (target !== undefined) {
      folders.current = joinRawPath(folders.current, target);
    }

    return [];
  }

  const program = words.findIndex(
    (word, index) => index >= start && posix.basename(word) === 'oxlint',
  );

  const isOxlintCommand =
    program !== -1 &&
    words
      .slice(start, program)
      .every((word) => launcherWords.has(posix.basename(word)) || word.startsWith('-'));

  return isOxlintCommand
    ? words.slice(program + 1).flatMap((word, index, rest) => {
        const value = pickFlagValue(word, rest[index + 1]);

        return value === null
          ? []
          : [
              {
                path: joinRawPath(folders.current, value),
                isOptional: value.split('/').includes('node_modules'),
              },
            ];
      })
    : [];
}

// `-c file`, `-c=file`, `-cfile`, `--config file` and `--config=file`
function pickFlagValue(word: string, following: string | undefined): string | null {
  if (word === '-c' || word === '--config') {
    return following ?? null;
  }

  const match = /^(?:--config=|-c=?)(?<value>.+)$/u.exec(word);

  return match?.groups?.['value'] ?? null;
}
