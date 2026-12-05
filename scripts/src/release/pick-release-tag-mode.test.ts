import { expect, test } from 'bun:test';
import { pickReleaseTagMode } from './pick-release-tag-mode.ts';

test.each([
  {
    title: 'no release PR waits for a tag',
    input: { sha: 'tested1', newest: null, isMergeContained: false },
    expected: { skipGitHubRelease: true, note: 'no merged release PR waits for a tag' },
  },
  {
    title: 'the release PR merged at the tested commit',
    input: {
      sha: 'merge1',
      newest: { number: 7, mergeCommit: 'merge1', mergedAt: '2026-01-02T00:00:00Z' },
      isMergeContained: true,
    },
    expected: {
      skipGitHubRelease: false,
      note: 'release PR #7 merged at the tested commit merge1; this run tags it',
    },
  },
  {
    title: 'the tested commit contains the merge commit',
    input: {
      sha: 'tested1',
      newest: { number: 7, mergeCommit: 'merge1', mergedAt: '2026-01-02T00:00:00Z' },
      isMergeContained: true,
    },
    expected: {
      skipGitHubRelease: false,
      note: 'release PR #7 merged at merge1, before the tested commit tested1; this run tags merge1 and the package holds tested1',
    },
  },
  {
    title: 'the merge commit is newer than the tested commit',
    input: {
      sha: 'tested1',
      newest: { number: 7, mergeCommit: 'merge1', mergedAt: '2026-01-02T00:00:00Z' },
      isMergeContained: false,
    },
    expected: {
      skipGitHubRelease: true,
      note: 'release PR #7 merged at merge1, which the tested commit tested1 does not contain; a later run tags it',
    },
  },
])('it picks the tag mode when $title', (row) => {
  expect(pickReleaseTagMode(row.input)).toStrictEqual(row.expected);
});
