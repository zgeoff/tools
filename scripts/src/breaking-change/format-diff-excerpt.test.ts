import { expect, test } from 'bun:test';
import { formatDiffExcerpt } from './format-diff-excerpt.ts';

test.each([
  ['an empty diff', '', 3, ''],
  ['fewer lines than the cap', 'a\nb\n', 3, 'a\nb\n'],
  ['exactly the cap', 'a\nb\nc\n', 3, 'a\nb\nc\n'],
  ['one line over the cap', 'a\nb\nc\nd\n', 3, 'a\nb\nc\n... 1 more lines\n'],
  ['many lines over the cap', 'a\nb\nc\nd\ne\nf\n', 3, 'a\nb\nc\n... 3 more lines\n'],
])('#formatDiffExcerpt handles %s', (_name, diff, lineCap, expected) => {
  expect(formatDiffExcerpt(diff, lineCap)).toBe(expected);
});
