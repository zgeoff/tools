import { expect, test } from 'bun:test';
import { ArgsValidationError, JsonOutputError } from 'gunshi';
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
    { args: {}, fields: [] },
    [],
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
    { args: { maxCount: { type: 'number' } }, fields: [] },
    [],
  );

  expect(issues).toStrictEqual([
    { flag: '--max-count', message: "Option '--max-count' is too large." },
  ]);
});

test('it names --json as a flag the command lacks when gunshi refuses to print JSON', () => {
  const issues = collectValidationIssues(
    new AggregateError(
      [
        new JsonOutputError('This command does not support --json', {
          code: 'err:json:not-supported',
        }),
      ],
      'The command line is wrong.',
    ),
    { args: {}, fields: [] },
    [],
  );

  expect(issues).toStrictEqual([{ flag: '--json', message: 'The command takes no such flag.' }]);
});

test.each([
  {
    code: 'err:arg:missing-value',
    values: { name: 'maxCount', expected: 'number' },
    given: [],
    issue: { flag: '--max-count', message: 'Give it a number.' },
  },
  {
    code: 'err:arg:missing-value',
    values: { name: 'maxCount', expected: 'number' },
    given: [
      { name: 'maxCount', rawName: '-m', value: 'none' },
      { name: 'maxCount', rawName: '--max-count', value: 'next', text: '3' },
    ],
    issue: { flag: '-m', message: 'Give it a number.' },
  },
  {
    code: 'err:arg:missing-value',
    values: { name: 'note', expected: 'string' },
    given: [],
    issue: { flag: '--note', message: 'Give it a value.' },
  },
  {
    code: 'err:arg:required-option',
    values: { name: 'maxCount' },
    given: [],
    issue: { flag: '--max-count', message: 'Give this flag. The command needs it.' },
  },
  {
    code: 'err:arg:required-positional',
    values: { name: 'shelf' },
    given: [],
    issue: {
      positional: 'shelf',
      message: 'Give this positional argument, as a word with no flag.',
    },
  },
  {
    code: 'err:arg:unknown-option',
    values: { name: 'binding', rawName: '--binding' },
    given: [],
    issue: { flag: '--binding', message: 'The command takes no such flag.' },
  },
  {
    code: 'err:arg:unknown-option',
    values: { name: 'coverType', rawName: '--coverType' },
    given: [],
    issue: { flag: '--coverType', message: 'The command takes no such flag.' },
  },
  {
    code: 'err:arg:unknown-option',
    values: { name: 'b', rawName: '-b' },
    given: [],
    issue: { flag: '-b', message: 'The command takes no such flag.' },
  },
  {
    code: 'err:arg:invalid-type',
    values: { name: 'maxCount', expected: 'number', actual: 'many' },
    given: [],
    issue: { flag: '--max-count', message: 'Give it a number, not `many`.' },
  },
  {
    code: 'err:arg:invalid-type',
    values: { name: 'maxCount', expected: 'number', actual: 'many' },
    given: [
      { name: 'maxCount', rawName: '-m', value: 'next', text: 'many' },
      { name: 'maxCount', rawName: '--max-count', value: 'next', text: '3' },
    ],
    issue: { flag: '-m', message: 'Give it a number, not `many`.' },
  },
  {
    code: 'err:arg:invalid-type',
    values: { name: 'dryRun', expected: 'boolean', actual: 'maybe' },
    given: [
      { name: 'dryRun', rawName: '-d', value: 'joined', text: 'maybe' },
      { name: 'dryRun', rawName: '--dry-run', value: 'none' },
    ],
    issue: { flag: '-d', message: 'It takes no value. Write `--dry-run` alone.' },
  },
  {
    code: 'err:arg:unexpected-value',
    values: { name: 'force', rawName: '--no-force', actual: 'true' },
    given: [],
    issue: {
      flag: '--no-force',
      message: 'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
    },
  },
  {
    code: 'err:arg:invalid-choice',
    values: { name: 'size', choices: '"small", "large"', actual: 'huge' },
    given: [],
    issue: { flag: '--size', message: 'Give it one of `small`, `large`, not `huge`.' },
  },
] as const)('it words a $code as the issue $issue', (row) => {
  const issues = collectValidationIssues(
    new AggregateError(
      [new ArgsValidationError('The value is wrong', { code: row.code, values: row.values })],
      'The command line is wrong.',
    ),
    {
      args: {
        maxCount: { type: 'number', short: 'm' },
        note: { type: 'string' },
        dryRun: { type: 'boolean', short: 'd' },
        force: { type: 'boolean', negatable: true },
        size: { type: 'enum', choices: ['small', 'large'] },
        shelf: { type: 'positional' },
      },
      fields: [],
    },
    row.given,
  );

  expect(issues).toStrictEqual([row.issue]);
});

test('it gives each refusal of one flag to the use that holds the refused value, in the order typed', () => {
  const issues = collectValidationIssues(
    new AggregateError(
      [
        new ArgsValidationError('The value is wrong', {
          code: 'err:arg:invalid-type',
          values: { name: 'maxCount', expected: 'number', actual: 'many' },
        }),
        new ArgsValidationError('The value is wrong', {
          code: 'err:arg:invalid-type',
          values: { name: 'maxCount', expected: 'number', actual: 'lots' },
        }),
        new ArgsValidationError('The value is wrong', {
          code: 'err:arg:invalid-type',
          values: { name: 'maxCount', expected: 'number', actual: 'many' },
        }),
      ],
      'The command line is wrong.',
    ),
    { args: { maxCount: { type: 'number', short: 'm' } }, fields: [] },
    [
      { name: 'maxCount', rawName: '-m', value: 'next', text: 'many' },
      { name: 'maxCount', rawName: '--max-count', value: 'joined', text: 'lots' },
      { name: 'maxCount', rawName: '--max-count', value: 'next', text: '3' },
      { name: 'maxCount', rawName: '--max-count', value: 'next', text: 'many' },
    ],
  );

  expect(issues).toStrictEqual([
    { flag: '-m', message: 'Give it a number, not `many`.' },
    { flag: '--max-count', message: 'Give it a number, not `lots`.' },
    { flag: '--max-count', message: 'Give it a number, not `many`.' },
  ]);
});
