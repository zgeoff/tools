import { expect, test } from 'bun:test';
import { collectBranchExtraPaths } from './collect-branch-extra-paths.ts';

test.each<{
  title: string;
  branch: [string, string, string][];
  allowed: string[];
  expected: string[];
}>([
  {
    title: 'a branch equal to main',
    branch: [['a.txt', '1', '100644']],
    allowed: [],
    expected: [],
  },
  {
    title: 'an added file that is not allowed',
    branch: [
      ['a.txt', '1', '100644'],
      ['b.txt', '2', '100644'],
    ],
    allowed: [],
    expected: ['b.txt'],
  },
  {
    title: 'an added file that is allowed',
    branch: [
      ['a.txt', '1', '100644'],
      ['b.txt', '2', '100644'],
    ],
    allowed: ['b.txt'],
    expected: [],
  },
  {
    title: 'a removed file',
    branch: [],
    allowed: [],
    expected: ['a.txt'],
  },
  {
    title: 'a changed blob',
    branch: [['a.txt', '3', '100644']],
    allowed: [],
    expected: ['a.txt'],
  },
  {
    title: 'a changed mode',
    branch: [['a.txt', '1', '100755']],
    allowed: [],
    expected: ['a.txt'],
  },
])('#collectBranchExtraPaths finds $expected for $title', (row) => {
  const main = new Map([['a.txt', { sha: '1', mode: '100644' }]]);
  const branch = new Map(row.branch.map(([path, sha, mode]) => [path, { sha, mode }]));

  expect(collectBranchExtraPaths(main, branch, new Set(row.allowed))).toStrictEqual(row.expected);
});
