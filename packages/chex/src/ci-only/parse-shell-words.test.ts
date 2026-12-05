import { expect, test } from 'bun:test';
import { parseShellWords } from './parse-shell-words.ts';

test.each([
  { text: 'oxlint --fix', expected: ['oxlint', '--fix'] },
  { text: '  oxlint   a.ts ', expected: ['oxlint', 'a.ts'] },
  {
    text: 'oxlint --config "lint config.json"',
    expected: ['oxlint', '--config', 'lint config.json'],
  },
  { text: "oxlint -c 'a b.json'", expected: ['oxlint', '-c', 'a b.json'] },
  { text: 'oxlint ""', expected: ['oxlint', ''] },
  { text: 'oxlint "it\'s" \'say "hi"\'', expected: ['oxlint', "it's", 'say "hi"'] },
])('it splits $text into words', (row) => {
  expect(parseShellWords(row.text)).toStrictEqual([...row.expected]);
});

test.each([
  { text: 'oxlint $PWD' },
  { text: 'oxlint "$PWD"' },
  { text: 'oxlint `pwd`' },
  { text: 'oxlint *.ts' },
  { text: 'oxlint a.ts && echo done' },
  { text: 'oxlint a.ts | cat' },
  { text: String.raw`oxlint a\ b` },
  { text: 'oxlint "unclosed' },
  { text: 'oxlint ~' },
])('it returns null for $text', (row) => {
  expect(parseShellWords(row.text)).toBeNull();
});
