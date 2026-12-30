import { expect, test } from 'bun:test';
import { parseReleaseAgeBlocks } from './parse-release-age-blocks.ts';

test('it parses each range the gate blocked, once', () => {
  const stderr = [
    'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)',
    'error: @isaacs/nonrecursive-glob-match@^1.1.13 failed to resolve',
    'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)',
    'error: No version matching "~2.0.1" found for specifier "left-pad" (blocked by minimum-release-age: 259200 seconds)',
  ].join('\n');

  expect(parseReleaseAgeBlocks(stderr)).toStrictEqual([
    { name: '@isaacs/nonrecursive-glob-match', range: '^1.1.13', gateSeconds: 604_800 },
    { name: 'left-pad', range: '~2.0.1', gateSeconds: 259_200 },
  ]);
});

test('it parses a blocked range of a peer dependency and a blocked dist-tag', () => {
  const stderr = [
    'error: No version matching "^2.0.0" found for peer dependency "react" (blocked by minimum-release-age: 604800 seconds)',
    'error: Package "left-pad" with tag "next" not found (all versions blocked by minimum-release-age: 604800 seconds)',
  ].join('\n');

  expect(parseReleaseAgeBlocks(stderr)).toStrictEqual([
    { name: 'react', range: '^2.0.0', gateSeconds: 604_800 },
    { name: 'left-pad', range: 'next', gateSeconds: 604_800 },
  ]);
});

test('it parses no block from a failure the gate did not cause', () => {
  expect(
    parseReleaseAgeBlocks('error: No version matching "^9.0.0" found for specifier "left-pad"\n'),
  ).toStrictEqual([]);
});
