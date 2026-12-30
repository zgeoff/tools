import { collectLatestExcludes } from './collect-latest-excludes.ts';
import type { IgnoreChange } from './plan-audit-ignores.ts';
import type { FixedPackage, ReleaseAgeExclude } from './types.ts';

interface AuditFixSummaryInput {
  readonly fixes: readonly FixedPackage[];
  readonly excludes: readonly ReleaseAgeExclude[];

  readonly expiredExcludes: readonly string[];
  readonly added: readonly IgnoreChange[];
  readonly renewed: readonly IgnoreChange[];
  readonly removed: readonly string[];
}

interface AuditFixSummary {
  readonly title: string;
  readonly body: string;

  readonly needsReview: boolean;
}

export function renderAuditFixSummary(input: AuditFixSummaryInput): AuditFixSummary {
  const ignores = input.added.length + input.renewed.length;
  const needsReview = ignores > 0;

  const sections = [
    renderFixes(input.fixes),
    renderExcludes(input.excludes),
    renderIgnores('Ignored until a fix can land', input.added),
    renderIgnores('Ignores renewed, because no fix can land yet', input.renewed),
    renderRemoved(input.removed),
    renderExpiredExcludes(input.expiredExcludes),
  ].filter((section) => section !== '');

  const lead = needsReview
    ? 'The audit-fix workflow opened this pull request after it ran `bun audit` on the base branch. It ignores advisories that no fix reaches, so it waits for a person to review it and never merges by itself.'
    : 'The audit-fix workflow opened this pull request after it ran `bun audit` on the base branch.';

  const body = `${[lead, ...sections].join('\n\n')}\n`;

  if (input.fixes.length > 0) {
    return { title: buildFixTitle(input.fixes, ignores), body, needsReview };
  }

  if (ignores > 0) {
    return {
      title: `chore(deps): ignore ${ignores} unfixed audit ${formatNoun('advisory', ignores)}`,
      body,
      needsReview,
    };
  }

  if (input.removed.length > 0 || input.expiredExcludes.length > 0) {
    return {
      title: buildDropTitle(input.removed.length, input.expiredExcludes.length),
      body,
      needsReview,
    };
  }

  return { title: '', body: '', needsReview: false };
}

function renderFixes(fixes: readonly FixedPackage[]): string {
  if (fixes.length === 0) {
    return '';
  }

  const rows = fixes.map((fix) => `- \`${fix.name}\` ${fix.from} → ${fix.to}`);

  return ['## Updated to a fixed release', ...rows].join('\n');
}

function renderExcludes(excludes: readonly ReleaseAgeExclude[]): string {
  if (excludes.length === 0) {
    return '';
  }

  // bunfig.toml holds one exclude per package, so its removal date is the latest of its releases.
  const kept = collectLatestExcludes(excludes);

  const dated = kept.flatMap((latest) => {
    if (latest.kind === 'first-party') {
      return [];
    }

    const releases = excludes.filter(
      (exclude) => exclude.kind !== 'first-party' && exclude.name === latest.name,
    );

    const [only] = releases;

    if (releases.length === 1 && only !== undefined) {
      return [
        `- ${renderRelease(only, true)}; remove the exclude on or after ${latest.agesPastGateOn}`,
      ];
    }

    return [
      `- \`${latest.name}\`: one exclude covers these releases; remove it on or after ${latest.agesPastGateOn}`,
      ...releases.map((exclude) => `  - ${renderRelease(exclude, false)}`),
    ];
  });

  const firstParty = kept.flatMap((exclude) =>
    exclude.kind === 'first-party' ? [`- \`${exclude.name}\``] : [],
  );

  const datedSection =
    dated.length === 0
      ? []
      : [
          'These fixes, and the dependencies they need, are younger than `minimumReleaseAge`, so `bunfig.toml` excludes them from the gate until they age past it.',
          ...dated,
        ];

  const firstPartySection =
    firstParty.length === 0
      ? []
      : [
          'These first-party dependencies of a fix keep their exclude for good, as the dependency-gates check requires; never remove it.',
          ...firstParty,
        ];

  return ['## Release-age excludes', ...datedSection, ...firstPartySection].join('\n');
}

function renderRelease(exclude: ReleaseAgeExclude, withName: boolean): string {
  if (exclude.kind === 'first-party') {
    return `\`${exclude.name}\``;
  }

  const name = withName ? `\`${exclude.name}\` ` : '';
  const role = exclude.kind === 'fix' ? '' : `, a dependency of a fix that needs ${exclude.range}`;

  return `${name}${exclude.version}${role}, published ${exclude.publishedOn}`;
}

function renderIgnores(heading: string, changes: readonly IgnoreChange[]): string {
  if (changes.length === 0) {
    return '';
  }

  const rows = changes.map(
    (change) =>
      `- ${change.advisory} in \`${change.package}\` (${change.title}), until ${change.expires}: ${change.reason}`,
  );

  return [`## ${heading}`, ...rows].join('\n');
}

function renderRemoved(removed: readonly string[]): string {
  if (removed.length === 0) {
    return '';
  }

  return [
    '## Ignores dropped, because the audit no longer reports them',
    ...removed.map((id) => `- ${id}`),
  ].join('\n');
}

function renderExpiredExcludes(names: readonly string[]): string {
  if (names.length === 0) {
    return '';
  }

  return [
    '## Release-age excludes dropped, because each release aged past the gate',
    ...names.map((name) => `- \`${name}\``),
  ].join('\n');
}

// commitlint's header-max-length rule allows 72 characters, and a squash merge makes the title the
// commit subject with ` (#<number>)` after it. 8 characters leave room for a four-digit number.
const maxTitleLength = 72 - ' (#9999)'.length;

function buildFixTitle(fixes: readonly FixedPackage[], ignores: number): string {
  const names = [...new Set(fixes.map((fix) => fix.name))];

  const suffix =
    ignores > 0
      ? `, ignore ${ignores} unfixed ${formatNoun('advisory', ignores)}`
      : ' to fix advisories';

  const title = `fix(deps): update ${names.join(', ')}${suffix}`;

  if (title.length <= maxTitleLength) {
    return title;
  }

  return `fix(deps): update ${names.length} ${formatNoun('package', names.length)}${suffix}`;
}

function formatNoun(noun: string, count: number): string {
  if (count === 1) {
    return noun;
  }

  return noun.endsWith('y') ? `${noun.slice(0, -1)}ies` : `${noun}s`;
}

function buildDropTitle(ignores: number, excludes: number): string {
  if (excludes === 0) {
    return `chore(deps): drop ${ignores} stale audit ${formatNoun('ignore', ignores)}`;
  }

  if (ignores === 0) {
    return `chore(deps): drop ${excludes} aged release-age ${formatNoun('exclude', excludes)}`;
  }

  return 'chore(deps): drop stale audit ignores and release-age excludes';
}
