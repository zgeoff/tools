// bun run appends the caller's arguments to the script's command. The script text says how many
// words the command had, so the words after them are the caller's. A command with quotes or shell
// syntax cannot be counted, so every word after its program counts.
export function pickExtraArgs(
  command: readonly string[],
  scriptText: string | undefined,
): readonly string[] {
  const baseText = scriptText?.match(/ -- (?<base>.*)$/su)?.groups?.['base'];

  if (baseText === undefined || /["'`$&|;()<>*\\]/u.test(baseText)) {
    return command.slice(1);
  }

  const baseWords = baseText.trim().split(/\s+/u).length;

  return command.slice(baseWords);
}
