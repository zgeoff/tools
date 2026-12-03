import { expect, test } from 'bun:test';
import { isReleaseTag } from './is-release-tag.ts';

test.each([
  ['a bare version', 'v1.2.3', true],
  ['a component version', 'tools-v1.2.3', true],
  ['a hyphenated component version', 'chex-cli-v10.0.12', true],
  ['a version with a word after it', 'v1.2.3docs', false],
  ['a component version with a word after it', 'tools-v1.2.3docs', false],
  ['a prerelease version', 'v1.2.3-rc.1', false],
  ['a version with no v', '1.2.3', false],
  ['a version with a word before the v', 'docsv1.2.3', false],
  ['a name with no version', 'not-a-release', false],
])('#isReleaseTag handles %s', (_name, tag, expected) => {
  expect(isReleaseTag(tag)).toBe(expected);
});
