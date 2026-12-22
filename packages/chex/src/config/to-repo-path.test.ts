import { expect, test } from 'bun:test';
import { toRepoPath } from './to-repo-path.ts';

test.each([
  ['deploy/brew.sh', 'deploy/brew.sh'],
  ['./deploy//brew.sh', 'deploy/brew.sh'],
  ['deploy/', 'deploy'],
  ['.', '.'],
  ['./', '.'],
])('it returns %j as git lists it', (path, expected) => {
  expect(toRepoPath(path)).toBe(expected);
});

test.each(['', '/etc/brew.sh', '..', '../brew.sh', 'deploy/../../brew.sh'])(
  'it returns undefined for %j, which names no path inside the repo',
  (path) => {
    expect(toRepoPath(path)).toBeUndefined();
  },
);
