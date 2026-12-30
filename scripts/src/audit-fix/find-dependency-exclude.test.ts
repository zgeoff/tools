import { expect, test } from 'bun:test';
import { findDependencyExclude } from './find-dependency-exclude.ts';

test('it excludes the newest version in the range, which ages past the gate a gate after it was published', () => {
  const exclude = findDependencyExclude(
    { name: '@isaacs/nonrecursive-glob-match', range: '^1.1.13', gateSeconds: 604_800 },
    {
      versions: ['1.1.12', '1.1.13', '1.2.0', '2.0.0', '1.3.0-beta.1'],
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
    agesPastGateOn: '2027-01-04',
  });
});

test('it rounds a gate of part of a day up to the next whole day', () => {
  const exclude = findDependencyExclude(
    { name: 'left-pad', range: '^1.0.0', gateSeconds: 90_000 },
    { versions: ['1.0.0'], publishedAt: { '1.0.0': '2026-12-28T10:00:00.000Z' } },
  );

  expect(exclude?.agesPastGateOn).toBe('2026-12-30');
});

test.each([
  ['no version matches the range', { versions: ['2.0.0'], publishedAt: { '2.0.0': '2026-12-28' } }],
  ['the registry lists no publish time', { versions: ['1.0.0'], publishedAt: {} }],
])('it finds no exclude when %s', (_title, releases) => {
  expect(
    findDependencyExclude({ name: 'left-pad', range: '^1.0.0', gateSeconds: 604_800 }, releases),
  ).toBeUndefined();
});
