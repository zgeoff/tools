import { expect, test } from 'bun:test';
import { parseExcludeNames } from './parse-exclude-names.ts';

test.each([
  { title: 'double-quoted names', body: '"alpha", "beta"', names: ['alpha', 'beta'] },
  { title: 'single-quoted names', body: "'alpha', 'beta'", names: ['alpha', 'beta'] },
  { title: 'a mix of both quotes', body: `"alpha", 'beta'`, names: ['alpha', 'beta'] },
  { title: 'an empty list', body: '', names: [] },
])('it reads $title', (row) => {
  expect(parseExcludeNames(row.body)).toStrictEqual(row.names);
});
