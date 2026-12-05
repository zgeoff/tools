import { parseShellWords } from './parse-shell-words.ts';

// bun run appends the caller's arguments to the script's command. The script text says what the
// command was, so the words after its own are the caller's. When the text holds shell syntax that
// chex cannot count, no word is known to be the caller's, so the result is empty.
export function pickExtraArgs(
  command: readonly string[],
  scriptText: string | undefined,
): readonly string[] {
  if (scriptText === undefined) {
    return command.slice(1);
  }

  const baseWords = splitBaseWords(scriptText);

  return baseWords === null ? [] : command.slice(baseWords.length);
}

// True when chex can tell the caller's arguments from the script's own: no script text to read, or a
// command after `--` that is plain words. A chained or expanded command hides them, and so does a
// later guard for another check, which is the one that gets bun's appended arguments.
export function canSeeCallerArgs(check: string, scriptText: string | undefined): boolean {
  if (scriptText === undefined) {
    return true;
  }

  const lastCheck = /^[\s\S]*\bci-only (?<check>\S+) -- /u.exec(scriptText)?.groups?.['check'];

  return lastCheck === check && splitBaseWords(scriptText) !== null;
}

function splitBaseWords(scriptText: string): string[] | null {
  const baseText = /^[\s\S]*\bci-only \S+ -- (?<base>[\s\S]*)$/u.exec(scriptText)?.groups?.['base'];

  return baseText === undefined ? null : parseShellWords(baseText);
}
