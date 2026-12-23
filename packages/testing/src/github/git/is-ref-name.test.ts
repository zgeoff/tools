import { expect, test } from 'bun:test';
import { isRefName } from './is-ref-name.ts';

// Each row's answer is what `git check-ref-format refs/heads/<name>` gives.
test.each([
  ['main', true],
  ['try/two', true],
  ['a.b', true],
  ['@', true],
  [`next${String.fromCodePoint(0x85)}line`, true],
  [`has${String.fromCodePoint(31)}unit`, false],
  ['bad..name', false],
  ['.hidden', false],
  ['try/.hidden', false],
  ['branch.lock', false],
  ['try.lock/two', false],
  ['ends.', false],
  ['ends/', false],
  ['two//slashes', false],
  ['has space', false],
  ['has~tilde', false],
  ['has^caret', false],
  ['has:colon', false],
  ['has?mark', false],
  ['has*star', false],
  ['has[bracket', false],
  ['has@{brace', false],
  [String.raw`has\backslash`, false],
  ['has\ttab', false],
  [`has${String.fromCodePoint(127)}delete`, false],
])('#isRefName answers %j with %p', (name, expected) => {
  expect(isRefName(name)).toBe(expected);
});
