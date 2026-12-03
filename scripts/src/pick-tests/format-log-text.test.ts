import { expect, test } from 'bun:test';
import { formatLogText } from './format-log-text.ts';

test.each([
  ['a line feed', 'docs/first\nsecond.md', String.raw`docs/first\x0asecond.md`],
  ['a carriage return', 'a\rb', String.raw`a\x0db`],
  ['an escape character', 'a\u001Bb', String.raw`a\x1bb`],
  ['a delete character', 'a\u007Fb', String.raw`a\x7fb`],
  ['a next line character', 'a\u0085b', String.raw`a\x85b`],
  ['a line separator', 'a\u2028b', String.raw`a\u2028b`],
  ['a paragraph separator', 'a\u2029b', String.raw`a\u2029b`],
  ['plain text', 'docs/a.md matches docs/**', 'docs/a.md matches docs/**'],
])('it escapes %s', (_label, text, expected) => {
  expect(formatLogText(text)).toBe(expected);
});
