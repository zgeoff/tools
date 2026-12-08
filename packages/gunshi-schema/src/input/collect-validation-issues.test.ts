import { expect, test } from 'bun:test';
import { ArgsValidationError } from 'gunshi';
import { collectValidationIssues } from './collect-validation-issues.ts';

test('it gives an issue with no flag for an error in which gunshi names no argument', () => {
  const issues = collectValidationIssues(
    new AggregateError(
      [
        new ArgsValidationError('Unexpected positional argument: aisle-5', {
          code: 'err:arg:unexpected-positional',
          values: { rawName: 'aisle-5' },
        }),
        new Error('The line ends early.'),
      ],
      'The command line is wrong.',
    ),
  );

  expect(issues).toStrictEqual([
    { message: 'Unexpected positional argument: aisle-5.' },
    { message: 'The line ends early.' },
  ]);
});

test('it keeps the text gunshi gives for a refusal it has no wording for, with its flag', () => {
  const issues = collectValidationIssues(
    new AggregateError(
      [
        new ArgsValidationError("Option '--max-count' is too large", {
          code: 'err:arg:too-large',
          values: { name: 'maxCount', max: 9 },
        }),
      ],
      'The command line is wrong.',
    ),
  );

  expect(issues).toStrictEqual([
    { flag: 'max-count', message: "Option '--max-count' is too large." },
  ]);
});

test.each([
  {
    code: 'err:arg:missing-value',
    values: { name: 'maxCount', expected: 'number' },
    issue: {
      flag: 'max-count',
      message: "Give it a value. Write `''` after it to pass an empty value.",
    },
  },
  {
    code: 'err:arg:required-option',
    values: { name: 'maxCount' },
    issue: { flag: 'max-count', message: 'Give this flag. The command needs it.' },
  },
  {
    code: 'err:arg:required-positional',
    values: { name: 'shelf' },
    issue: { flag: 'shelf', message: 'Give this positional argument, as a word with no flag.' },
  },
  {
    code: 'err:arg:unknown-option',
    values: { name: 'binding', rawName: '--binding' },
    issue: { flag: 'binding', message: 'The command takes no such flag.' },
  },
  {
    code: 'err:arg:unknown-option',
    values: { name: 'coverType', rawName: '--coverType' },
    issue: { flag: 'coverType', message: 'The command takes no such flag.' },
  },
  {
    code: 'err:arg:unknown-option',
    values: { name: 'b', rawName: '-b' },
    issue: { flag: 'b', message: 'The command takes no such flag.' },
  },
  {
    code: 'err:arg:invalid-type',
    values: { name: 'maxCount', expected: 'number', actual: 'many' },
    issue: { flag: 'max-count', message: 'Give it a number, not `many`.' },
  },
  {
    code: 'err:arg:invalid-choice',
    values: { name: 'size', choices: '"small", "large"', actual: 'huge' },
    issue: { flag: 'size', message: 'Give it one of "small", "large", not `huge`.' },
  },
] as const)('it words a $code as an issue of the flag $issue.flag', (row) => {
  const issues = collectValidationIssues(
    new AggregateError(
      [new ArgsValidationError('The value is wrong', { code: row.code, values: row.values })],
      'The command line is wrong.',
    ),
  );

  expect(issues).toStrictEqual([row.issue]);
});
