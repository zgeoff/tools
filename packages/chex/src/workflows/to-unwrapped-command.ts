// Wrappers that run the command after them, with the options that take a value.
const wrappers: Readonly<Record<string, ReadonlySet<string>>> = {
  sudo: new Set(['-u', '-g', '-h', '-p', '-C', '-r', '-t', '-U', '-D', '-R', '-T']),
  env: new Set(['-u', '-C', '-S']),
  nohup: new Set(),
  time: new Set(),
  nice: new Set(['-n']),
};

// The words of a command without the wrappers that sudo, env, nohup, time or nice put before it, so
// `sudo -E systemctl start x` reads as `systemctl start x`.
export function toUnwrappedCommand(words: readonly string[]): string[] {
  let index = 0;

  for (;;) {
    const valueOptions = wrappers[words[index] ?? ''];

    if (valueOptions === undefined) {
      return words.slice(index);
    }

    index += 1;

    while (index < words.length && (words[index] ?? '').startsWith('-')) {
      index += valueOptions.has(words[index] ?? '') ? 2 : 1;
    }
  }
}
