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
