import { expect, test } from 'bun:test';
import { buildGitMode } from './build-git-mode.ts';

test.each([
  ['0644', '100644'],
  ['0755', '100755'],
  ['0700', '100755'],
  ['0600', '100644'],
])('it turns the manifest mode %s into the git mode %s', (mode, expected) => {
  expect(buildGitMode(mode)).toBe(expected);
});
