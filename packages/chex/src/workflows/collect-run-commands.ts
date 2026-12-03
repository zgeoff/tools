import { parseShellWords } from '../shell/parse-shell-words.ts';
import type { ShellWord } from '../shell/parse-shell-words.ts';

// Each simple command of a run, as its words after any NAME=value assignments. A new line and each
// shell operator end a command.
export function collectRunCommands(run: string): ShellWord[][] {
  const commands: ShellWord[][] = [[]];

  for (const word of parseShellWords(run)) {
    if (word.isOperator) {
      commands.push([]);
    } else if (!word.isAssignment || commands.at(-1)?.length !== 0) {
      commands.at(-1)?.push(word);
    }
  }

  return commands.filter((command) => command.length > 0);
}
