import { expect, test } from 'bun:test';
import { parseOpenIssues } from './parse-open-issues.ts';

test('it reads the number, title and author login of each issue', () => {
  const issues = parseOpenIssues([
    { number: 9, title: 'Unrelated bug', author: { is_bot: false, login: 'casey' } },
    { number: 12, title: 'Dependency Dashboard', author: { is_bot: true, login: 'app/renovate' } },
  ]);

  expect(issues).toStrictEqual([
    { number: 9, title: 'Unrelated bug', author: 'casey' },
    { number: 12, title: 'Dependency Dashboard', author: 'app/renovate' },
  ]);
});

test.each([
  ['a value that is not a list', { message: 'Not Found' }],
  ['an issue with no number', [{ title: 'Unrelated bug', author: { login: 'casey' } }]],
  ['an issue with no title', [{ number: 9, author: { login: 'casey' } }]],
  ['an issue with no author', [{ number: 9, title: 'Unrelated bug', author: null }]],
])('it returns null for %s', (_label, value) => {
  expect(parseOpenIssues(value)).toBeNull();
});
