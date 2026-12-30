import { collectLatestExcludes } from './collect-latest-excludes.ts';
import { parseExcludeNames } from './parse-exclude-names.ts';
import { hasListComment, renderExcludeList } from './render-exclude-list.ts';
import type { ReleaseAgeExclude } from './types.ts';

// TOML allows indented keys, as under an [install] table.
const excludesLine = /^[ \t]*minimumReleaseAgeExcludes\s*=\s*\[/mu;
const gateLine = /^[ \t]*minimumReleaseAge\s*=.*$/mu;

export function buildBunfigWithExcludes(
  source: string,
  releases: readonly ReleaseAgeExclude[],
): string {
  const excludes = collectLatestExcludes(releases);
  const bunfig = buildBunfigWithLaterExpiries(source, excludes);
  const existing = excludesLine.exec(bunfig);
  const current = existing === null ? [] : collectExcludeNames(bunfig, existing.index);
  const added = excludes.filter((exclude) => !current.includes(exclude.name));

  if (added.length === 0) {
    return bunfig;
  }

  const comments = added.map((exclude) => `${renderExcludeComment(exclude)}\n`).join('');
  const names = added.map((exclude) => exclude.name);

  if (existing !== null) {
    const end = bunfig.indexOf(']', existing.index);
    const currentList = bunfig.slice(existing.index, end);

    // oxfmt keeps a list with comments as written, so only a list with none is laid out afresh.
    const list = hasListComment(currentList)
      ? `${buildListWithNames(currentList, names)}]`
      : renderExcludeList([...current, ...names]);

    return `${bunfig.slice(0, existing.index)}${comments}${list}${bunfig.slice(end + 1)}`;
  }

  const gate = gateLine.exec(bunfig);

  if (gate === null) {
    throw new Error('bunfig.toml sets no minimumReleaseAge, so no release needs an exclude');
  }

  const end = gate.index + gate[0].length;
  const list = renderExcludeList(names);

  return `${bunfig.slice(0, end)}\n\n${comments}${list}${bunfig.slice(end)}`;
}

// An exclude already in the list keeps the latest expiry of every release that needs it, so the
// expiry prune can't drop it while a later release still needs it.
function buildBunfigWithLaterExpiries(
  bunfig: string,
  excludes: readonly ReleaseAgeExclude[],
): string {
  let result = bunfig;

  for (const exclude of excludes) {
    if (exclude.kind === 'first-party') {
      continue;
    }

    const line = new RegExp(
      `^[ \\t]*# ${RegExp.escape(exclude.name)} \\S+ \\(published .*\\) ages past the gate ~(?<date>\\d{4}-\\d{2}-\\d{2}) — remove then \\(audit-fix\\)$`,
      'mu',
    ).exec(result);

    const date = line?.groups?.['date'];

    if (line !== null && date !== undefined && date < exclude.agesPastGateOn) {
      result = `${result.slice(0, line.index)}${renderExcludeComment(exclude)}${result.slice(line.index + line[0].length)}`;
    }
  }

  return result;
}

// The expiry prune parses this comment, so every kind that expires keeps its shape.
function renderExcludeComment(exclude: ReleaseAgeExclude): string {
  if (exclude.kind === 'first-party') {
    return `# ${exclude.name} is first-party, so the release-age gate never applies to it (audit-fix)`;
  }

  const role =
    exclude.kind === 'fix'
      ? `patches ${exclude.advisories.join(' + ')}`
      : `matches ${exclude.range}, which an audit fix needs`;

  return `# ${exclude.name} ${exclude.version} (published ${exclude.publishedOn}, ${role}) ages past the gate ~${exclude.agesPastGateOn} — remove then (audit-fix)`;
}

function collectExcludeNames(bunfig: string, start: number): string[] {
  const end = bunfig.indexOf(']', start);

  if (end === -1) {
    throw new Error('bunfig.toml has a minimumReleaseAgeExcludes list with no closing bracket');
  }

  const body = bunfig.slice(bunfig.indexOf('[', start) + 1, end);

  return parseExcludeNames(body);
}

function buildListWithNames(listUpToBracket: string, names: readonly string[]): string {
  // A comma after a `#` on the last entry's line would sit inside the TOML comment.
  const lastQuote = Math.max(listUpToBracket.lastIndexOf('"'), listUpToBracket.lastIndexOf("'"));
  const isEmpty = lastQuote === -1;
  const rest = listUpToBracket.slice(lastQuote + 1);

  const separated =
    isEmpty || /^\s*,/u.test(rest)
      ? listUpToBracket
      : `${listUpToBracket.slice(0, lastQuote + 1)},${rest}`;

  const body = separated.trimEnd();

  return `${body}\n${names.map((name) => `  "${name}",\n`).join('')}`;
}
