import { expect, test } from 'bun:test';
import { collectTopLevelKeys } from './collect-top-level-keys.ts';

test.each([
  ['plain keys', 'scripts: []\ntimeout-minutes: 5\n', ['scripts', 'timeout-minutes']],
  ['a repeated key', 'a: 1\na: 2\n', ['a', 'a']],
  ['a quoted key', '"timeout-minutes": 5\n', ['timeout-minutes']],
  ['a single-quoted key', "'scripts': []\n", ['scripts']],
  ['a key with an escaped newline', '"a\\nb": 1\n', ['a\nb']],
  ['nested keys and comments', '# note\nslow-tests:\n  e2e: always\n', ['slow-tests']],
  ['a key with no value', 'scripts:\n', ['scripts']],
  ['a comment only', '# nothing\n', []],
])('#collectTopLevelKeys lists the keys of %s', (_, text, expected) => {
  expect(collectTopLevelKeys(text)).toStrictEqual(expected);
});
