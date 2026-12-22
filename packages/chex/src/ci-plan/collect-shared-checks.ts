import type { CheckName } from '../cli/check-names.ts';
import { parseChexArgs } from '../cli/parse-chex-args.ts';
import { findChexArgs } from './find-chex-args.ts';

// The checks that read a repo's own chex.config.ts. The shared workflow runs neither, so a repo lists
// the one it configures.
const repoOwnedChecks: ReadonlySet<CheckName> = new Set(['name-leaks', 'shell-scripts']);

export function collectSharedChecks(command: string | undefined): readonly string[] {
  if (command === undefined) {
    return [];
  }

  return splitSimpleCommands(command).flatMap((words) => {
    const chexArgs = findChexArgs(words);

    if (chexArgs === undefined) {
      return [];
    }

    const request = parseChexArgs(chexArgs);

    return request.kind === 'checks'
      ? request.names.filter((name) => !repoOwnedChecks.has(name))
      : [];
  });
}

// Splits a command line into simple commands at &&, ||, ; and |, and into words with the quotes
// removed, so that "chex" reads as chex and a quoted operator stays in its word.
function splitSimpleCommands(command: string): string[][] {
  const commands: string[][] = [[]];
  let word: string | undefined;
  let quote: string | undefined;

  const endWord = (): void => {
    if (word !== undefined) {
      commands.at(-1)?.push(word);
      word = undefined;
    }
  };

  for (const char of command) {
    if (quote !== undefined) {
      if (char === quote) {
        quote = undefined;
      } else {
        word = (word ?? '') + char;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
      word ??= '';
    } else if (/\s/u.test(char)) {
      endWord();
    } else if (char === '&' || char === '|' || char === ';') {
      endWord();

      if (commands.at(-1)?.length !== 0) {
        commands.push([]);
      }
    } else {
      word = (word ?? '') + char;
    }
  }

  endWord();

  return commands.filter((words) => words.length > 0);
}
