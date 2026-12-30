import { parseExcludeNames } from './parse-exclude-names.ts';
import { hasListComment, renderExcludeList } from './render-exclude-list.ts';

interface ReleaseAgeExcludeBase {
  readonly name: string;
  readonly version: string;

  readonly publishedOn: string;

  readonly agesPastGateOn: string;
}

// A fix is a release that patches advisories; a dependency is a release that a fix needs, which
// the gate blocked while bun resolved the fix.
export type ReleaseAgeExclude =
  | (ReleaseAgeExcludeBase & { readonly kind: 'fix'; readonly advisories: readonly string[] })
  | (ReleaseAgeExcludeBase & { readonly kind: 'dependency'; readonly range: string });

const excludesLine = /^minimumReleaseAgeExcludes\s*=\s*\[/mu;
const gateLine = /^minimumReleaseAge\s*=.*$/mu;

export function buildBunfigWithExcludes(
  bunfig: string,
  excludes: readonly ReleaseAgeExclude[],
): string {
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

function collectExcludeNames(bunfig: string, start: number): string[] {
  const end = bunfig.indexOf(']', start);

  if (end === -1) {
    throw new Error('bunfig.toml has a minimumReleaseAgeExcludes list with no closing bracket');
  }

  const body = bunfig.slice(bunfig.indexOf('[', start) + 1, end);

  return parseExcludeNames(body);
}

// buildBunfigWithoutExpiredExcludes reads this comment back, so both kinds keep its shape.
function renderExcludeComment(exclude: ReleaseAgeExclude): string {
  const role =
    exclude.kind === 'fix'
      ? `patches ${exclude.advisories.join(' + ')}`
      : `matches ${exclude.range}, which an audit fix needs`;

  return `# ${exclude.name} ${exclude.version} (published ${exclude.publishedOn}, ${role}) ages past the gate ~${exclude.agesPastGateOn} — remove then (audit-fix)`;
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
