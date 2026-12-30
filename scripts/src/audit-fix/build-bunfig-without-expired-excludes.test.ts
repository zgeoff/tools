import { expect, test } from 'bun:test';
import { buildBunfigWithoutExpiredExcludes } from './build-bunfig-without-expired-excludes.ts';

test('it drops an audit-fix exclude whose release has aged past the gate', () => {
  const bunfig = `minimumReleaseAge = 604800\n# qs is a person's exclude\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = [\n  "qs",\n  "hono",\n]\n`;
  const result = buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-17');

  expect(result).toStrictEqual({
    bunfig: `minimumReleaseAge = 604800\n# qs is a person's exclude\nminimumReleaseAgeExcludes = ["qs"]\n`,
    removed: ['hono'],
  });

  expect(Bun.TOML.parse(result.bunfig)).toStrictEqual({
    minimumReleaseAge: 604_800,
    minimumReleaseAgeExcludes: ['qs'],
  });
});

test('it drops the exclude of a dependency of a fix once it ages past the gate', () => {
  const bunfig = `[install]\n  minimumReleaseAge = 604800\n  # @isaacs/nonrecursive-glob-match 1.2.0 (published 2026-12-28, matches ^1.1.13, which an audit fix needs) ages past the gate ~2027-01-04 — remove then (audit-fix)\n  minimumReleaseAgeExcludes = ["qs", "@isaacs/nonrecursive-glob-match"]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2027-01-04')).toStrictEqual({
    bunfig: '[install]\n  minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["qs"]\n',
    removed: ['@isaacs/nonrecursive-glob-match'],
  });
});

test('it drops an aged exclude from a list on one line', () => {
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["qs", "hono"]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-15').bunfig).toBe(
    'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["qs"]\n',
  );
});

test('it drops the first entry of a list on one line without a stray space', () => {
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["hono", "beta"]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-15').bunfig).toBe(
    'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["beta"]\n',
  );
});

test('it joins the remaining entries on one line when they fit', () => {
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = [\n  "alpha",\n  "hono",\n  "beta",\n]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-15').bunfig).toBe(
    'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["alpha", "beta"]\n',
  );
});

test('it keeps the remaining entries on several lines when they pass the print width', () => {
  const first = '@example-scope/first-package-with-a-rather-long-name';
  const second = '@example-scope/second-package-with-a-rather-long-name';
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["${first}", "hono", "${second}"]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-15').bunfig).toBe(
    `minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = [\n  "${first}",\n  "${second}",\n]\n`,
  );
});

test('it keeps the comment inside the brackets and the layout when it drops an entry', () => {
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = [\n  # keep qs for now\n  "qs",\n  "hono",\n]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-15').bunfig).toBe(
    'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = [\n  # keep qs for now\n  "qs",\n]\n',
  );
});

test('it keeps an audit-fix exclude whose release is still younger than the gate', () => {
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["hono"]\n`;

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-14')).toStrictEqual({
    bunfig,
    removed: [],
  });
});

test('it keeps an exclude with no audit-fix comment', () => {
  const bunfig =
    'minimumReleaseAge = 604800\n# hono 4.13.0 ages past the gate ~2026-08-10 — remove then (#837)\nminimumReleaseAgeExcludes = ["hono"]\n';

  expect(buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-17').removed).toBeEmpty();
});

test("it keeps a person's entry that shares a row with an aged exclude", () => {
  const bunfig = `minimumReleaseAge = 604800\n# hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = [\n  "hono", "qs",\n  "nanoid",\n]\n`;
  const result = buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-17');

  expect(result).toStrictEqual({
    bunfig: 'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["qs", "nanoid"]\n',
    removed: ['hono'],
  });

  expect(Bun.TOML.parse(result.bunfig)).toStrictEqual({
    minimumReleaseAge: 604_800,
    minimumReleaseAgeExcludes: ['qs', 'nanoid'],
  });
});

test('it drops an aged exclude whose comment oxfmt indented inside the array', () => {
  const bunfig = `minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = [\n  "qs",\n  # hono 4.13.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\n  "hono",\n]\n`;
  const result = buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-17');

  expect(result).toStrictEqual({
    bunfig: 'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["qs"]\n',
    removed: ['hono'],
  });

  expect(Bun.TOML.parse(result.bunfig)).toStrictEqual({
    minimumReleaseAge: 604_800,
    minimumReleaseAgeExcludes: ['qs'],
  });
});

test('it keeps a single-quoted name in the list when it drops an aged exclude', () => {
  const bunfig = `minimumReleaseAge = 604800\n# alpha 1.0.0 (published 2026-10-08, patches GHSA-8j4g-w8fx-2239) ages past the gate ~2026-10-15 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["alpha", 'beta']\n`;
  const result = buildBunfigWithoutExpiredExcludes(bunfig, '2026-10-17');

  expect(result).toStrictEqual({
    bunfig: 'minimumReleaseAge = 604800\nminimumReleaseAgeExcludes = ["beta"]\n',
    removed: ['alpha'],
  });
});
