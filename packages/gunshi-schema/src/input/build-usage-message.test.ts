import { expect, test } from 'bun:test';
import { buildUsageMessage } from './build-usage-message.ts';

test.each([
  {
    name: 'the text of its one issue after the flag',
    issues: [{ flag: 'input', message: 'It holds no JSON.' }],
    message: '--input: It holds no JSON.',
  },
  {
    name: 'the text of its one issue after a short flag with one dash',
    issues: [{ flag: 'h', message: 'It takes no value.' }],
    message: '-h: It takes no value.',
  },
  {
    name: 'the text of its one issue after a positional in angle brackets',
    issues: [{ flag: 'reason', message: 'Give the argument.' }],
    message: '<reason>: Give the argument.',
  },
  {
    name: 'the text of its one issue after the flag and the place inside its value',
    issues: [{ flag: 'input', path: ['lines', 0], message: 'Too long.' }],
    message: '--input at lines.0: Too long.',
  },
  {
    name: 'the text of its one issue on one line, for a word that holds a line break',
    issues: [{ message: 'Leave out `b-7\nb-8`.' }],
    message: 'Leave out `b-7 b-8`.',
  },
  {
    name: 'the text of its one issue on one line, for a word that holds a line separator',
    issues: [{ message: 'Leave out `b-7\u2028b-8`.' }],
    message: 'Leave out `b-7 b-8`.',
  },
  {
    name: 'the text of its one issue on one line, for a word that holds a paragraph separator',
    issues: [{ message: 'Leave out `b-7\u2029b-8`.' }],
    message: 'Leave out `b-7 b-8`.',
  },
  {
    name: 'the text of its one issue alone, for an issue with no flag',
    issues: [{ message: 'Leave out `b-7`.' }],
    message: 'Leave out `b-7`.',
  },
  {
    name: 'a count of its issues, for more than one',
    issues: [
      { flag: 'book', message: 'Leave it out.' },
      { flag: 'days', message: 'Leave it out.' },
    ],
    message: 'The command line has 2 problems.',
  },
])('it gives $name', (row) => {
  const fields = [
    { flag: 'reason', positional: true },
    { flag: 'input', positional: false },
  ];

  expect(buildUsageMessage(row.issues, fields)).toBe(row.message);
});

test('it prints a flag that shares its name with no positional with dashes', () => {
  const message = buildUsageMessage([{ flag: 'reason', message: 'Give it once.' }], []);

  expect(message).toBe('--reason: Give it once.');
});
