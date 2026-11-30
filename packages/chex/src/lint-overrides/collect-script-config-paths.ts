import { posix } from 'node:path';

// The files that the scripts of a package.json pass to oxlint with `-c` or `--config`, as paths
// against the repo root. A relative path counts against the folder of the package.json.
export function collectScriptConfigPaths(path: string, text: string): string[] {
  return parseScripts(text).flatMap((script) =>
    collectConfigArguments(script).map((argument) =>
      argument.startsWith('/') ? argument : posix.join(posix.dirname(path), argument),
    ),
  );
}

function parseScripts(text: string): string[] {
  let manifest: unknown;

  try {
    manifest = JSON.parse(text);
  } catch {
    return [];
  }

  const scripts: unknown =
    typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'scripts') : null;

  return typeof scripts === 'object' && scripts !== null
    ? Object.values(scripts).filter((script): script is string => typeof script === 'string')
    : [];
}

const separators = new Set(['&&', '||', ';', '|', '&']);

function collectConfigArguments(script: string): string[] {
  const words = script
    .replaceAll(/(?<separator>[;&|]+)/gu, ' $<separator> ')
    .split(/\s+/u)
    .filter((word) => word !== '')
    .map((word) => stripQuotes(word));

  const found: string[] = [];
  let isInOxlint = false;

  for (const [index, word] of words.entries()) {
    if (separators.has(word)) {
      isInOxlint = false;
    } else if (posix.basename(word) === 'oxlint') {
      isInOxlint = true;
    } else if (isInOxlint) {
      const flagValue = pickFlagValue(word, words[index + 1]);

      if (flagValue !== null) {
        found.push(flagValue);
      }
    }
  }

  return found;
}

function stripQuotes(word: string): string {
  return word.replaceAll(/^["']|["']$/gu, '');
}

const configFlags = new Set(['-c', '--config']);

function pickFlagValue(word: string, following: string | undefined): string | null {
  if (configFlags.has(word)) {
    return following === undefined || separators.has(following) ? null : following;
  }

  const equalsIndex = word.indexOf('=');

  return equalsIndex > 0 && configFlags.has(word.slice(0, equalsIndex))
    ? stripQuotes(word.slice(equalsIndex + 1))
    : null;
}
