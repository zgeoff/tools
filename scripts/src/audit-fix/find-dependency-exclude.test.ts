import { expect, test } from 'bun:test';
import { findDependencyExclude } from './find-dependency-exclude.ts';

test('it excludes the newest version in the range, dated the first whole day past the gate', () => {
  const exclude = findDependencyExclude(
    { name: '@isaacs/nonrecursive-glob-match', range: '^1.1.13', gateSeconds: 604_800 },
    {
      versions: ['1.1.12', '1.1.13', '1.2.0', '2.0.0', '1.3.0-beta.1'],
      deprecated: [],
      distTags: { latest: '2.0.0' },
      publishedAt: {
        '1.1.12': '2026-11-01T10:00:00.000Z',
        '1.1.13': '2026-12-26T10:00:00.000Z',
        '1.2.0': '2026-12-28T10:00:00.000Z',
        '2.0.0': '2026-12-29T10:00:00.000Z',
        '1.3.0-beta.1': '2026-12-29T11:00:00.000Z',
      },
    },
  );

  expect(exclude).toStrictEqual({
    kind: 'dependency',
    name: '@isaacs/nonrecursive-glob-match',
    version: '1.2.0',
    range: '^1.1.13',
    publishedOn: '2026-12-28',
    agesPastGateOn: '2027-01-05',
  });
});

test('it excludes the newest version in the range that is not deprecated', () => {
  const exclude = findDependencyExclude(
    { name: 'left-pad', range: '^1.0.0', gateSeconds: 604_800 },
    {
      versions: ['1.1.0', '1.2.0'],
      deprecated: ['1.2.0'],
      distTags: {},
      publishedAt: { '1.1.0': '2026-12-29T23:00:00.000Z', '1.2.0': '2026-12-25T12:00:00.000Z' },
    },
  );

  expect(exclude).toStrictEqual({
    kind: 'dependency',
    name: 'left-pad',
    version: '1.1.0',
    range: '^1.0.0',
    publishedOn: '2026-12-29',
    agesPastGateOn: '2027-01-06',
  });
});

test('it excludes a deprecated version when every version in the range is deprecated', () => {
  const exclude = findDependencyExclude(
    { name: 'left-pad', range: '^1.0.0', gateSeconds: 604_800 },
    {
      versions: ['1.2.0'],
      deprecated: ['1.2.0'],
      distTags: {},
      publishedAt: { '1.2.0': '2026-12-25T12:00:00.000Z' },
    },
  );

  expect(exclude).toStrictEqual({
    kind: 'dependency',
    name: 'left-pad',
    version: '1.2.0',
    range: '^1.0.0',
    publishedOn: '2026-12-25',
    agesPastGateOn: '2027-01-02',
  });
});

test('it excludes the version of a blocked dist-tag', () => {
  const exclude = findDependencyExclude(
    { name: 'left-pad', range: 'next', gateSeconds: 604_800 },
    {
      versions: ['1.0.0', '2.0.0-rc.1'],
      deprecated: [],
      distTags: { latest: '1.0.0', next: '2.0.0-rc.1' },
      publishedAt: {
        '1.0.0': '2026-01-01T00:00:00.000Z',
        '2.0.0-rc.1': '2026-12-28T00:00:00.000Z',
      },
    },
  );

  expect(exclude).toStrictEqual({
    kind: 'dependency',
    name: 'left-pad',
    version: '2.0.0-rc.1',
    range: 'next',
    publishedOn: '2026-12-28',
    agesPastGateOn: '2027-01-04',
  });
});

test.each([
  [
    'no version matches the range',
    { versions: ['2.0.0'], deprecated: [], distTags: {}, publishedAt: { '2.0.0': '2026-12-28' } },
  ],
  [
    'the registry lists no publish time',
    { versions: ['1.0.0'], deprecated: [], distTags: {}, publishedAt: {} },
  ],
])('it finds no exclude when %s', (_title, releases) => {
  expect(
    findDependencyExclude({ name: 'left-pad', range: '^1.0.0', gateSeconds: 604_800 }, releases),
  ).toBeUndefined();
});
