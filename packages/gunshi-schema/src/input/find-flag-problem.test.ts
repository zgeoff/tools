import { expect, test } from 'bun:test';
import { parseArgs, resolveArgs } from 'gunshi';
import { buildGunshiFlags } from '../flags/build-gunshi-flags.ts';
import { findFlagProblem } from './find-flag-problem.ts';

test.each([
  {
    name: 'a value flag with no value',
    argv: ['--reason'],
    message: "Give a value after --reason. Write `''` after a flag to pass an empty value.",
  },
  {
    name: 'a file flag with no value',
    argv: ['--reason-file', '--force'],
    message: "Give a value after --reason-file. Write `''` after a flag to pass an empty value.",
  },
  {
    name: 'a value given to a boolean flag',
    argv: ['--force=false'],
    message:
      '--force takes no value. Write the flag alone to turn it on, or `--no-<flag>` to turn it off.',
  },
  {
    name: 'a single-value flag given twice',
    argv: ['--reason', 'stale', '--reason', 'done'],
    message: 'Give --reason once. Only a flag that takes a list can repeat.',
  },
  {
    name: 'a single-value flag given by its long and its short name',
    argv: ['--reason', 'stale', '-r', 'done'],
    message: 'Give --reason once. Only a flag that takes a list can repeat.',
  },
  {
    name: 'a file flag given twice',
    argv: ['--reason-file', 'a.txt', '--reason-file', 'b.txt'],
    message: 'Give --reason-file once. Only a flag that takes a list can repeat.',
  },
  {
    name: 'a flag and its file flag together',
    argv: ['--reason', 'done', '--reason-file', 'reason.txt'],
    message: 'Give --reason or --reason-file, not both.',
  },
  {
    name: 'a short flag and its file flag together',
    argv: ['-r', 'done', '--reason-file', 'reason.txt'],
    message: 'Give --reason or --reason-file, not both.',
  },
  { name: 'a flag alone', argv: ['--reason', 'done', '--force'], message: undefined },
  { name: 'a file flag alone', argv: ['--reason-file', 'reason.txt'], message: undefined },
  { name: 'a list flag given twice', argv: ['--labels', 'a', '--labels', 'b'], message: undefined },
  { name: 'an empty value', argv: ['--reason', ''], message: undefined },
])('it finds $message for $name', (row) => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        reason: { type: 'string' },
        force: { type: 'boolean' },
        labels: { type: 'array', items: { type: 'string' } },
      },
    },
    { flags: { reason: { short: 'r', fromFile: true } } },
  );

  const tokens = parseArgs([...row.argv]);
  const problem = findFlagProblem(flags, { ...resolveArgs(flags.args, tokens), tokens });

  expect(problem).toBe(row.message);
});
