import { expect, test } from 'bun:test';
import { formatHumanUsage } from './format-human-usage.ts';

test.each([
  {
    name: 'a flag',
    issue: { flag: 'due-date', message: 'Too late.' },
    line: '--due-date: Too late.',
  },
  {
    name: 'a flag and the place inside its value',
    issue: { flag: 'address', path: ['lines', 0], message: 'Too long.' },
    line: '--address at lines.0: Too long.',
  },
  {
    name: 'a flag of one letter',
    issue: { flag: 'd', message: 'Give it a number.' },
    line: '-d: Give it a number.',
  },
  {
    name: 'a flag, a path key and a message that each hold a line break',
    issue: { flag: 'due\ndate', path: ['first\r\nline'], message: 'Too late.\n  Pick a day.' },
    line: '--due date at first line: Too late. Pick a day.',
  },
  {
    name: 'a flag and an empty path',
    issue: { flag: 'address', path: [], message: 'Too long.' },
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

test('it prints each issue on its own line, without the message', () => {
  const text = formatHumanUsage({
    kind: 'usage',
    message: 'The command line has 2 problems.',
    issues: [
      { flag: 'days', message: 'Give it a number.' },
      { flag: 'note', message: 'Give it once.' },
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

test('it prints a message of two lines on one line for a result with no issues', () => {
  const text = formatHumanUsage({ kind: 'usage', message: 'Log out first.\nThen log in again.' });

  expect(text).toBe('Log out first. Then log in again.');
});
