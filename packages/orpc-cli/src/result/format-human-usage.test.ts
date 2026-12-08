import { expect, test } from 'bun:test';
import { formatHumanUsage } from './format-human-usage.ts';

test.each([
  {
    name: 'a flag',
    issue: { flag: '--due-date', message: 'Too late.' },
    line: '--due-date: Too late.',
  },
  {
    name: 'a flag and the place inside its value',
    issue: { flag: '--address', path: ['lines', 0], message: 'Too long.' },
    line: '--address at lines.0: Too long.',
  },
  {
    name: 'a short flag',
    issue: { flag: '-d', message: 'Give it a number.' },
    line: '-d: Give it a number.',
  },
  {
    name: 'a flag and an empty path',
    issue: { flag: '--address', path: [], message: 'Too long.' },
    line: '--address: Too long.',
  },
  {
    name: 'a path with no flag',
    issue: { path: ['owner', 'name'], message: 'No such field.' },
    line: 'owner.name: No such field.',
  },
  {
    name: 'neither a flag nor a path',
    issue: { message: 'Send an object.' },
    line: 'Send an object.',
  },
])('it prints an issue with $name as $line', (row) => {
  const text = formatHumanUsage({ kind: 'usage', message: 'Invalid input.', issues: [row.issue] });

  expect(text).toBe(row.line);
});

test.each([
  { name: 'a line feed', end: '\n' },
  { name: 'a carriage return and a line feed', end: '\r\n' },
  { name: 'a vertical tab', end: '\v' },
  { name: 'a form feed', end: '\f' },
  { name: 'a next-line character', end: '\u0085' },
  { name: 'a line separator', end: '\u2028' },
  { name: 'a paragraph separator', end: '\u2029' },
])('it prints on one line an issue whose flag, path key and message each hold $name', (row) => {
  const text = formatHumanUsage({
    kind: 'usage',
    message: 'Invalid input.',
    issues: [
      {
        flag: `--due${row.end}date`,
        path: [`first${row.end}line`],
        message: `Too late.${row.end}  Pick a day.`,
      },
    ],
  });

  expect(text).toBe('--due date at first line: Too late. Pick a day.');
});

test('it prints each issue on its own line, without the message', () => {
  const text = formatHumanUsage({
    kind: 'usage',
    message: 'The command line has 2 problems.',
    issues: [
      { flag: '--days', message: 'Give it a number.' },
      { flag: '--note', message: 'Give it once.' },
    ],
  });

  expect(text).toBe('--days: Give it a number.\n--note: Give it once.');
});

test.each([
  { name: 'no issues', usage: { kind: 'usage', message: 'Log out first.' } },
  {
    name: 'an empty list of issues',
    usage: { kind: 'usage', message: 'Log out first.', issues: [] },
  },
] as const)('it prints the message of a result with $name', (row) => {
  expect(formatHumanUsage(row.usage)).toBe('Log out first.');
});

test.each([
  { name: 'a line feed', end: '\n' },
  { name: 'a line separator', end: '\u2028' },
  { name: 'a paragraph separator', end: '\u2029' },
])('it prints a message that holds $name on one line for a result with no issues', (row) => {
  const text = formatHumanUsage({
    kind: 'usage',
    message: `Log out first.${row.end}Then log in again.`,
  });

  expect(text).toBe('Log out first. Then log in again.');
});

test.each([
  {
    name: 'a positional as its name in angle brackets',
    issue: { positional: 'item', message: 'Give the argument.' },
    line: '<item>: Give the argument.',
  },
  {
    name: 'a camelCase positional by the name its usage line shows',
    issue: { positional: 'shelfName', message: 'Give the argument.' },
    line: '<shelfName>: Give the argument.',
  },
  {
    name: 'a long flag of one letter with two dashes',
    issue: { flag: '--x', message: 'Give it a value.' },
    line: '--x: Give it a value.',
  },
  {
    name: 'a short flag that shares its letter with a positional as the flag',
    issue: { flag: '-n', message: 'Give it a value.' },
    line: '-n: Give it a value.',
  },
])('it prints $name', (row) => {
  const text = formatHumanUsage({ kind: 'usage', message: 'Invalid input.', issues: [row.issue] });

  expect(text).toBe(row.line);
});
