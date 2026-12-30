import { expect, test } from 'bun:test';
import { collectLatestExcludes } from './collect-latest-excludes.ts';
import type { ReleaseAgeExclude } from './types.ts';

test.each([
  {
    title: 'the release that ages past the gate last, listed first',
    excludes: [
      {
        kind: 'dependency',
        name: 'left-pad',
        version: '1.0.0',
        range: '^1.0.0',
        publishedOn: '2026-12-29',
        agesPastGateOn: '2027-01-06',
      },
      {
        kind: 'dependency',
        name: 'left-pad',
        version: '2.0.0',
        range: '^2.0.0',
        publishedOn: '2026-12-27',
        agesPastGateOn: '2027-01-04',
      },
    ],
    kept: [
      {
        kind: 'dependency',
        name: 'left-pad',
        version: '1.0.0',
        range: '^1.0.0',
        publishedOn: '2026-12-29',
        agesPastGateOn: '2027-01-06',
      },
    ],
  },
  {
    title: 'the release that ages past the gate last, listed second',
    excludes: [
      {
        kind: 'dependency',
        name: 'left-pad',
        version: '1.0.0',
        range: '^1.0.0',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-05',
      },
      {
        kind: 'fix',
        name: 'left-pad',
        version: '2.0.0',
        advisories: ['GHSA-aaaa-bbbb-cccc'],
        publishedOn: '2026-12-29',
        agesPastGateOn: '2027-01-06',
      },
    ],
    kept: [
      {
        kind: 'fix',
        name: 'left-pad',
        version: '2.0.0',
        advisories: ['GHSA-aaaa-bbbb-cccc'],
        publishedOn: '2026-12-29',
        agesPastGateOn: '2027-01-06',
      },
    ],
  },
  {
    title: 'the first-party exclude, which never expires',
    excludes: [
      {
        kind: 'dependency',
        name: '@zgeoff/std',
        version: '1.0.0',
        range: '^1.0.0',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-05',
      },
      { kind: 'first-party', name: '@zgeoff/std' },
    ],
    kept: [{ kind: 'first-party', name: '@zgeoff/std' }],
  },
] satisfies readonly {
  readonly title: string;
  readonly excludes: readonly ReleaseAgeExclude[];
  readonly kept: readonly ReleaseAgeExclude[];
}[])('it keeps one exclude per package: $title', (row) => {
  expect(collectLatestExcludes(row.excludes)).toStrictEqual(row.kept);
});
