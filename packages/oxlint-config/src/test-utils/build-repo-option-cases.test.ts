import { expect, test } from 'bun:test';
import type { RepoOptionCase } from './build-repo-option-cases.ts';
import { buildRepoOptionCases } from './build-repo-option-cases.ts';

test('it builds a case with no option and a case with the option for each option', () => {
  const cases = buildRepoOptionCases();

  expect(cases).toHaveLength(22);
  expect(cases.filter((entry) => entry.setting === 'error')).toHaveLength(11);
});

test('it puts the target of every case inside its files', () => {
  const cases = buildRepoOptionCases();

  expect(cases).toSatisfyAll((entry: RepoOptionCase) =>
    Object.keys(entry.files).some((path) => path.startsWith(entry.target)),
  );
});
