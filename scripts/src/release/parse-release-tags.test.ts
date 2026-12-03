import { expect, test } from 'bun:test';
import { parseReleaseTags } from './parse-release-tags.ts';

test('it returns the tag and commit of each released path', () => {
  const text = JSON.stringify({
    releases_created: 'true',
    'packages/std--sha': 'aaa',
    'packages/std--tag_name': 'std-v1.0.0',
    'packages/cup--sha': 'bbb',
  });

  expect(parseReleaseTags(text)).toStrictEqual([
    { tag: 'std-v1.0.0', commit: 'aaa' },
    { tag: 'an unnamed tag', commit: 'bbb' },
  ]);
});

test('it returns the tag and commit of a release at the root', () => {
  const text = JSON.stringify({ sha: 'aaa', tag_name: 'v2.0.0' });

  expect(parseReleaseTags(text)).toStrictEqual([{ tag: 'v2.0.0', commit: 'aaa' }]);
});

test('it returns no tag when release-please created no release', () => {
  const text = JSON.stringify({ releases_created: 'false', prs_created: 'true' });

  expect(parseReleaseTags(text)).toStrictEqual([]);
});

test('it returns null for text that is no JSON object', () => {
  expect(parseReleaseTags('not json')).toBeNull();
});
