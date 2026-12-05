import { expect, test } from 'bun:test';
import { pickNewestReleasePR } from './pick-newest-release-pr.ts';

test('it picks the PR that merged last', () => {
  const older = { number: 7, mergeCommit: 'aaa', mergedAt: '2026-01-02T00:00:00Z' };
  const newer = { number: 8, mergeCommit: 'bbb', mergedAt: '2026-01-03T00:00:00Z' };

  expect(pickNewestReleasePR([newer, older])).toStrictEqual(newer);
});

test('it picks no PR from an empty list', () => {
  expect(pickNewestReleasePR([])).toBeNull();
});
