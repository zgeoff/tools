import { expect, test } from 'bun:test';
import { parseRepoSubset } from './parse-repo-subset.ts';

test.each([
  ['', []],
  ['example/a', ['example/a']],
  [' example/a, example/b ,', ['example/a', 'example/b']],
])('it parses %j into the repos it names', (text, expected) => {
  expect(parseRepoSubset(text)).toStrictEqual(expected);
});
