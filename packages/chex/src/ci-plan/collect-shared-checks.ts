import { parseChexArgs } from '../cli/parse-chex-args.ts';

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

    return request.kind === 'checks' ? request.names : [];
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

const chexWord = /(?:^|\/)chex$|^@zgeoff\/chex(?:@\S*)?$/u;
const assignment = /^\w+=/u;

// The arguments after chex when the command runs chex itself, as a path, or through bunx, npx or
// bun x. A command that only mentions chex as an argument, such as echo chex, runs no check.
function findChexArgs(words: readonly string[]): readonly string[] | undefined {
  const start = words.findIndex((word) => !assignment.test(word));
  const [first, second] = words.slice(start);

  if (start === -1 || first === undefined) {
    return undefined;
  }

  if (chexWord.test(first)) {
    return words.slice(start + 1);
  }

  const runnerLength = runnerWordCount(first, second);

  if (runnerLength === 0) {
    return undefined;
  }

  const rest = words.slice(start + runnerLength);
  const toolIndex = rest.findIndex((word) => !word.startsWith('-'));
  const tool = rest[toolIndex];
  const args = rest.slice(toolIndex + 1);

  return tool !== undefined && chexWord.test(tool) ? args : undefined;
}

const runners = new Set(['bunx', 'npx']);

function runnerWordCount(first: string, second: string | undefined): number {
  if (runners.has(first)) {
    return 1;
  }

  return first === 'bun' && second === 'x' ? 2 : 0;
}
