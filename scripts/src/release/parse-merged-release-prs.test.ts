import { expect, test } from 'bun:test';
import { parseMergedReleasePRs } from './parse-merged-release-prs.ts';

test('it returns the number, merge commit and merge time of each PR', () => {
  const text = JSON.stringify([
    { number: 7, mergeCommit: { oid: 'abc' }, mergedAt: '2026-01-02T00:00:00Z' },
  ]);

  expect(parseMergedReleasePRs(text)).toStrictEqual([
    { number: 7, mergeCommit: 'abc', mergedAt: '2026-01-02T00:00:00Z' },
  ]);
});

test('it skips a PR with no merge commit', () => {
  const text = JSON.stringify([{ number: 7, mergeCommit: null, mergedAt: '2026-01-02T00:00:00Z' }]);

  expect(parseMergedReleasePRs(text)).toStrictEqual([]);
});

test('it returns no PR for JSON that is no list', () => {
  expect(parseMergedReleasePRs('{}')).toStrictEqual([]);
});
