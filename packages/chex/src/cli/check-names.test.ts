import { expect, test } from 'bun:test';
import { isCheckName } from './check-names.ts';

test('it reads each docs check and each repo check as a check name', () => {
  expect(
    [
      'prose',
      'length',
      'links',
      'readmes',
      'skill',
      'commits',
      'local-paths',
      'test-timeouts',
      'lint-overrides',
      'test-layout',
      'name-leaks',
      'shell-scripts',
      'workflows',
      'dependency-gates',
      'uncommitted',
      'typecheck',
      'pr-body',
    ].filter((name) => !isCheckName(name)),
  ).toStrictEqual([]);
});

test('it reads init, a path and an empty string as no check name', () => {
  expect(
    ['init', 'docs/guide.md', '', 'Length'].filter((value) => isCheckName(value)),
  ).toStrictEqual([]);
});
