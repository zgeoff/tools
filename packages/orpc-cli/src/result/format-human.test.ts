import { expect, test } from 'bun:test';
import { formatHuman } from './format-human.ts';

test('it prints each top-level field of an object on a line, with text as it is', () => {
  const text = formatHuman({
    book: 'b-7',
    days: 14,
    tags: ['sf'],
    shelf: { name: 'maps' },
    due: null,
  });

  expect(text).toBe('book: b-7\ndays: 14\ntags: ["sf"]\nshelf: {"name":"maps"}\ndue: null');
});

test.each([
  { output: ['fiction', 'maps'], text: '["fiction","maps"]' },
  { output: 7, text: '7' },
  { output: 'maps', text: '"maps"' },
  { output: undefined, text: 'null' },
])('it prints the output $output as JSON', (row) => {
  expect(formatHuman(row.output)).toBe(row.text);
});
