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
