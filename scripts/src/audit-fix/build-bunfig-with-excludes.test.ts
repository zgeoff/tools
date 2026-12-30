import { expect, test } from 'bun:test';
import { buildBunfigWithExcludes } from './build-bunfig-with-excludes.ts';
import { buildBunfigWithoutExpiredExcludes } from './build-bunfig-without-expired-excludes.ts';

test('it adds the list under the gate when bunfig.toml has none', () => {
  const bunfig = '[install]\nminimumReleaseAge = 604800\n\n[test]\npreload = []\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toBe(
    '[install]\nminimumReleaseAge = 604800\n\n# hono 4.13.0 (published 2026-10-15, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-22 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["hono"]\n\n[test]\npreload = []\n',
  );
});

test('it writes one exclude for a fix and a dependency release of one package, dated by the later one', () => {
  const bunfig = '[install]\nminimumReleaseAge = 604800\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        kind: 'dependency',
        name: 'foo',
        version: '1.1.0',
        range: '^1.1.0',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-05',
      },
      {
        kind: 'fix',
        name: 'foo',
        version: '2.0.0',
        advisories: ['GHSA-aaaa-bbbb-cccc'],
        publishedOn: '2026-12-29',
        agesPastGateOn: '2027-01-06',
      },
    ]),
  ).toBe(
    '[install]\nminimumReleaseAge = 604800\n\n# foo 2.0.0 (published 2026-12-29, patches GHSA-aaaa-bbbb-cccc) ages past the gate ~2027-01-06 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["foo"]\n',
  );
});

test('it adds the name to an indented list under an indented gate', () => {
  const bunfig = '[install]\n  minimumReleaseAge = 604800\n  minimumReleaseAgeExcludes = ["qs"]\n';

  const result = buildBunfigWithExcludes(bunfig, [
    {
      kind: 'dependency',
      name: 'left-pad',
      version: '1.0.0',
      range: '^1.0.0',
      publishedOn: '2026-12-28',
      agesPastGateOn: '2027-01-04',
    },
  ]);

  expect(Bun.TOML.parse(result)).toStrictEqual({
    install: { minimumReleaseAge: 604_800, minimumReleaseAgeExcludes: ['qs', 'left-pad'] },
  });
});

test('it writes a new list under an indented gate', () => {
  const bunfig = '[install]\n  minimumReleaseAge = 604800\n\n[test]\npreload = []\n';
  const result = buildBunfigWithExcludes(bunfig, [{ kind: 'first-party', name: '@zgeoff/std' }]);

  expect(Bun.TOML.parse(result)).toStrictEqual({
    install: { minimumReleaseAge: 604_800, minimumReleaseAgeExcludes: ['@zgeoff/std'] },
    test: { preload: [] },
  });
});

test('it moves the expiry of an exclude already in the list to the later release that needs it', () => {
  const bunfig =
    '[install]\nminimumReleaseAge = 604800\n# foo 1.2.0 (published 2026-12-28, matches ^1.0.0, which an audit fix needs) ages past the gate ~2027-01-04 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["foo"]\n';

  const result = buildBunfigWithExcludes(bunfig, [
    {
      kind: 'fix',
      name: 'foo',
      version: '2.0.0',
      publishedOn: '2026-12-30',
      agesPastGateOn: '2027-01-06',
      advisories: ['GHSA-8j4g-w8fx-2239'],
    },
  ]);

  expect(result).toBe(
    '[install]\nminimumReleaseAge = 604800\n# foo 2.0.0 (published 2026-12-30, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2027-01-06 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["foo"]\n',
  );
});

test('it keeps an exclude comment the expiry prune reads when a dist-tag holds a parenthesis', () => {
  const result = buildBunfigWithExcludes('[install]\nminimumReleaseAge = 604800\n', [
    {
      kind: 'dependency',
      name: 'left-pad',
      version: '2.0.0',
      range: 'next)',
      publishedOn: '2026-12-28',
      agesPastGateOn: '2027-01-04',
    },
  ]);

  expect(buildBunfigWithoutExpiredExcludes(result, '2027-01-04')).toStrictEqual({
    bunfig: '[install]\nminimumReleaseAge = 604800\n\nminimumReleaseAgeExcludes = []\n',
    removed: ['left-pad'],
  });
});

test('it notes the range a fix needs in the comment of a dependency exclude', () => {
  const bunfig = '[install]\nminimumReleaseAge = 604800\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        kind: 'dependency',
        name: '@isaacs/nonrecursive-glob-match',
        version: '1.2.0',
        range: '^1.1.13',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-04',
      },
    ]),
  ).toBe(
    '[install]\nminimumReleaseAge = 604800\n\n# @isaacs/nonrecursive-glob-match 1.2.0 (published 2026-12-28, matches ^1.1.13, which an audit fix needs) ages past the gate ~2027-01-04 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["@isaacs/nonrecursive-glob-match"]\n',
  );
});

test('it writes a new list on several lines when one line would pass the print width', () => {
  const bunfig = 'minimumReleaseAge = 604800\n';

  const names = [
    '@example-scope/first-long-package-name',
    '@example-scope/second-long-package-name',
  ];

  const result = buildBunfigWithExcludes(
    bunfig,
    names.map((name) => ({
      name,
      version: '1.0.0',
      publishedOn: '2026-10-15',
      agesPastGateOn: '2026-10-22',
      kind: 'fix',
      advisories: ['GHSA-8j4g-w8fx-2239'],
    })),
  );

  expect(result).toEndWith(
    'minimumReleaseAgeExcludes = [\n  "@example-scope/first-long-package-name",\n  "@example-scope/second-long-package-name",\n]\n',
  );
});

test('it joins a list on several lines that holds no comment when it fits on one line', () => {
  const bunfig =
    'minimumReleaseAge = 604800\n# qs patches an advisory\nminimumReleaseAgeExcludes = [\n  "qs",\n]\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toBe(
    'minimumReleaseAge = 604800\n# qs patches an advisory\n# hono 4.13.0 (published 2026-10-15, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-22 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["qs", "hono"]\n',
  );
});

test('it appends to a list that holds a comment inside the brackets and keeps the layout', () => {
  const bunfig =
    'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = [\n  # qs patches an advisory\n  "qs",\n]\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toBe(
    'minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-15, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-22 — remove then (audit-fix)\nminimumReleaseAgeExcludes = [\n  # qs patches an advisory\n  "qs",\n  "hono",\n]\n',
  );
});

test('it moves a list on one line to several lines when the new entry passes the print width', () => {
  const longName = '@example-scope/a-package-with-a-rather-long-name';
  const bunfig = `minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["qs", "${longName}"]\n`;

  const result = buildBunfigWithExcludes(bunfig, [
    {
      name: '@example-scope/another-package-with-a-long-name',
      version: '4.13.0',
      publishedOn: '2026-10-15',
      agesPastGateOn: '2026-10-22',
      kind: 'fix',
      advisories: ['GHSA-8j4g-w8fx-2239'],
    },
  ]);

  expect(result).toEndWith(
    `minimumReleaseAgeExcludes = [\n  "qs",\n  "${longName}",\n  "@example-scope/another-package-with-a-long-name",\n]\n`,
  );
});

test('it appends to a list on one line', () => {
  const bunfig = 'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["qs"]\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toBe(
    'minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-15, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-22 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["qs", "hono"]\n',
  );
});

test('it leaves bunfig.toml unchanged when the list already holds the package', () => {
  const bunfig = 'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["hono"]\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toBe(bunfig);
});

test('it rejects a bunfig.toml with no release-age gate', () => {
  expect(() =>
    buildBunfigWithExcludes('[install]\nexact = true\n', [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toThrow('bunfig.toml sets no minimumReleaseAge, so no release needs an exclude');
});

test('it puts the comma before a comment on the last entry', () => {
  const bunfig =
    'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = [\n  "qs" # patches an advisory\n]\n';

  const result = buildBunfigWithExcludes(bunfig, [
    {
      name: 'hono',
      version: '4.13.0',
      publishedOn: '2026-10-15',
      agesPastGateOn: '2026-10-22',
      kind: 'fix',
      advisories: ['GHSA-8j4g-w8fx-2239'],
    },
  ]);

  expect(result).toBe(
    'minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-15, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-22 — remove then (audit-fix)\nminimumReleaseAgeExcludes = [\n  "qs", # patches an advisory\n  "hono",\n]\n',
  );

  expect(Bun.TOML.parse(result)).toStrictEqual({
    minimumReleaseAge: 604_800,
    minimumReleaseAgeExcludes: ['qs', 'hono'],
  });
});

test('it fills an empty list on one line', () => {
  const bunfig = 'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = []\n';

  expect(
    buildBunfigWithExcludes(bunfig, [
      {
        name: 'hono',
        version: '4.13.0',
        publishedOn: '2026-10-15',
        agesPastGateOn: '2026-10-22',
        kind: 'fix',
        advisories: ['GHSA-8j4g-w8fx-2239'],
      },
    ]),
  ).toBe(
    'minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-15, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-22 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["hono"]\n',
  );
});

test('it keeps a single-quoted name in the list when it adds an exclude', () => {
  const bunfig = "minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ['beta']\n";

  const result = buildBunfigWithExcludes(bunfig, [
    {
      name: 'alpha',
      version: '1.0.0',
      publishedOn: '2026-10-15',
      agesPastGateOn: '2026-10-22',
      kind: 'fix',
      advisories: ['GHSA-8j4g-w8fx-2239'],
    },
  ]);

  expect(Bun.TOML.parse(result)).toStrictEqual({
    minimumReleaseAge: 604_800,
    minimumReleaseAgeExcludes: ['beta', 'alpha'],
  });
});
