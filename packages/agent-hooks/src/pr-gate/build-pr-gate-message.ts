import { parseShellCommands } from '../skill-gate/parse-shell-commands.ts';
import type { ShellCommand, ShellWord } from '../skill-gate/types.ts';
import { collectGhPrCommands } from './collect-gh-pr-commands.ts';
import type { GhPrCommand } from './types.ts';

// A command position: the start of the text, or after a separator, with variable assignments
// before gh.
const ghPrCommand =
  /(?<=^|[\n;&|({])(?<lead>[ \t]*(?:[A-Za-z_]\w*=\S*[ \t]+)*)gh[ \t]+pr[ \t]+(?<subcommand>create|edit)\b/gu;

const reason =
  '`chex pr` checks the title and body before gh runs, because CI fails a PR when either is wrong.';

// The text the agent reads. `bun x @zgeoff/chex` runs the chex that the repo installs: Bun looks in
// node_modules, from the folder and each folder above it, before it asks npm, and the hook only
// refuses a repo that installs a chex with `chex pr`.
export function buildPrGateMessage(
  commandText: string,
  commands: readonly GhPrCommand[],
  refused: ReadonlySet<number>,
): string {
  // An agent that wrote the body file earlier in the same call takes it as written, unless the
  // refusal says otherwise.
  const holdsMore = parseShellCommands(commandText)?.length !== 1;
  const matches = [...commandText.matchAll(ghPrCommand)];

  // A match that is no gh command, such as a line of a heredoc, shifts the count, and then the
  // replacement could change the wrong text.
  if (matches.length !== commands.length) {
    return fallback(holdsMore);
  }

  let rewritten = '';
  let copied = 0;

  for (const [index, match] of matches.entries()) {
    if (refused.has(index)) {
      const lead = match.groups?.['lead'] ?? '';
      const subcommand = match.groups?.['subcommand'] ?? '';

      rewritten += `${commandText.slice(copied, match.index)}${lead}bun x @zgeoff/chex pr ${subcommand}`;
      copied = match.index + match[0].length;
    }
  }

  rewritten += commandText.slice(copied);

  if (!isRewriteFaithful(commandText, rewritten, refused)) {
    return fallback(holdsMore);
  }

  const action = holdsMore
    ? 'run the whole command below, not only its `chex pr` call. No part of your command ran, so the rest has to run again too.'
    : 'run the command below instead. No part of your command ran.';

  return `pr-gate: ${action} ${reason}\n\n${rewritten}`;
}

function fallback(holdsMore: boolean): string {
  const rest = holdsMore ? ', so run the rest of it again too' : '';

  return `pr-gate: run your command again with \`gh pr create\` or \`gh pr edit\` replaced by \`bun x @zgeoff/chex pr create\` or \`bun x @zgeoff/chex pr edit\`, and keep every argument. No part of it ran${rest}. ${reason}`;
}

// Reads both texts as a shell would: the refused gh commands must have become chex commands, and
// every other word, heredoc and separator must be as it was. A match inside a heredoc or a quote
// changes something else and fails the check.
function isRewriteFaithful(
  original: string,
  rewritten: string,
  refused: ReadonlySet<number>,
): boolean {
  const before = parseShellCommands(original);
  const after = parseShellCommands(rewritten);

  if (before === null || after === null) {
    return false;
  }

  let ghIndex = -1;

  const expected = before.map((command) => {
    if (collectGhPrCommands([command], '/').length === 0) {
      return command;
    }

    ghIndex += 1;

    return refused.has(ghIndex) ? toChexCommand(command) : command;
  });

  return Bun.deepEquals(after, expected);
}

const chexWords: readonly ShellWord[] = ['bun', 'x', '@zgeoff/chex'].map((text) => ({
  text,
  literal: true,
}));

function toChexCommand(command: ShellCommand): ShellCommand {
  const start = command.words.findIndex((word) => word.text === 'gh');

  return {
    ...command,
    words: [...command.words.slice(0, start), ...chexWords, ...command.words.slice(start + 1)],
  };
}
