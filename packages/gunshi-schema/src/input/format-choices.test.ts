import { expect, test } from 'bun:test';
import { formatChoices } from './format-choices.ts';

test.each([
  {
    name: 'plain words',
    choices: ['small', 'x-large', 'v1.2'],
    text: '`small`, `x-large`, `v1.2`',
  },
  { name: 'a choice of two words', choices: ['top shelf'], text: "`'top shelf'`" },
  { name: 'an empty choice', choices: ['', 'small'], text: "`''`, `small`" },
  { name: 'a choice that holds a single quote', choices: ["reader's"], text: "`'reader'\\''s'`" },
  { name: 'a choice that a shell would expand', choices: ['$HOME', '*'], text: "`'$HOME'`, `'*'`" },
])('it formats $name as $text', (row) => {
  expect(formatChoices(row.choices)).toBe(row.text);
});
