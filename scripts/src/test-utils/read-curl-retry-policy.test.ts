import { expect, test } from 'bun:test';
import { readCurlRetryPolicy } from './read-curl-retry-policy.ts';

test.each([
  ['curl -fsSL --fail-early --retry 6 --retry-all-errors -o a "$URL/a"', '--fail-early, --retry 6'],
  ['curl -fsSL --retry 60 --retry-all-errors -o a "$URL/a"', 'no --fail-early, --retry 60'],
  ['curl -fsSL --fail-early\n  -o a "$URL/a"', '--fail-early, no --retry'],
])('it reads %p as %p', (command, expected) => {
  expect(readCurlRetryPolicy(command)).toBe(expected);
});
