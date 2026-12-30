import { parseExcludeNames } from './parse-exclude-names.ts';
import { hasListComment, renderExcludeList } from './render-exclude-list.ts';

interface BunfigWithoutExpiredExcludes {
  readonly bunfig: string;

  readonly removed: readonly string[];
}

const excludeComment =
  /^[ \t]*# (?<name>\S+) \S+ \(published [^)]*\) ages past the gate ~(?<date>\d{4}-\d{2}-\d{2}) — remove then \(audit-fix\)\n/gmu;

export function buildBunfigWithoutExpiredExcludes(
  bunfig: string,
  today: string,
): BunfigWithoutExpiredExcludes {
  const removed: string[] = [];

  const withoutComments = bunfig.replaceAll(excludeComment, (line, ...rest: unknown[]) => {
    const groups = rest.at(-1);
    const name = isGroups(groups) ? groups['name'] : undefined;
    const date = isGroups(groups) ? groups['date'] : undefined;

    if (name === undefined || date === undefined || date > today) {
      return line;
    }

    removed.push(name);

    return '';
  });

  if (removed.length === 0) {
    return { bunfig, removed };
  }

  return { bunfig: buildBunfigWithoutNames(withoutComments, removed), removed };
}

function isGroups(value: unknown): value is Record<string, string | undefined> {
  return typeof value === 'object' && value !== null;
}

function buildBunfigWithoutNames(bunfig: string, names: readonly string[]): string {
  const start = /^[ \t]*minimumReleaseAgeExcludes\s*=\s*\[/mu.exec(bunfig);

  if (start === null) {
    return bunfig;
  }

  const end = bunfig.indexOf(']', start.index);
  const list = bunfig.slice(start.index, end);

  if (!hasListComment(list)) {
    const kept = parseExcludeNames(list).filter((name) => !names.includes(name));

    return `${bunfig.slice(0, start.index)}${renderExcludeList(kept)}${bunfig.slice(end + 1)}`;
  }

  return `${bunfig.slice(0, start.index)}${buildListWithoutNames(list, names)}${bunfig.slice(end)}`;
}

function buildListWithoutNames(source: string, names: readonly string[]): string {
  let list = source;

  for (const name of names) {
    const escaped = RegExp.escape(name);

    const entry = new RegExp(`(?:"${escaped}"|'${escaped}')\\s*,?[ \\t]*`, 'u');

    list = list
      .split('\n')
      .map((line) => line.replace(entry, ''))
      .filter(
        (line, index, lines) => index === 0 || index === lines.length - 1 || line.trim() !== '',
      )
      .join('\n');
  }

  return list;
}
