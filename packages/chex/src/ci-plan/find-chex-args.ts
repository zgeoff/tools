const chexWord = /(?:^|\/)chex$|^@zgeoff\/chex(?:@\S*)?$/u;
const assignment = /^\w+=/u;

// The arguments after chex when the command runs chex itself, as a path, or through bunx, npx or
// bun x. A command that only mentions chex as an argument, such as echo chex, runs no check.
export function findChexArgs(words: readonly string[]): readonly string[] | undefined {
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
