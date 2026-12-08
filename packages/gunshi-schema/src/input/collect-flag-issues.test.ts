import { expect, test } from 'bun:test';
import { parseArgs, resolveArgs } from 'gunshi';
import { buildGunshiFlags } from '../flags/build-gunshi-flags.ts';
import { collectFlagIssues } from './collect-flag-issues.ts';

test.each([
  {
    name: 'a string flag with no value',
    argv: ['--reason'],
    issues: [
      { flag: '--reason', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a string flag given by its short name with no value',
    argv: ['-r'],
    issues: [
      { flag: '-r', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a list flag of strings with no value',
    argv: ['--labels'],
    issues: [
      { flag: '--labels', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a file flag with no value',
    argv: ['--reason-file', '--force'],
    issues: [{ flag: '--reason-file', message: 'Give it a value.' }],
  },
  {
    name: 'a number flag given by its short name with no value',
    argv: ['-m'],
    issues: [{ flag: '-m', message: 'Give it a number.' }],
  },
  {
    name: 'a flag of choices with no value',
    argv: ['--size'],
    issues: [{ flag: '--size', message: 'Give it one of `small`, `large`.' }],
  },
  {
    name: 'a JSON-text flag with no value',
    argv: ['--address'],
    issues: [{ flag: '--address', message: 'Give it a value.' }],
  },
  {
    name: 'text given to a number flag by its short name',
    argv: ['-m', 'many'],
    issues: [{ flag: '-m', message: 'Give it a number, not `many`.' }],
  },
  {
    name: 'a value given to a boolean flag',
    argv: ['--force=false'],
    issues: [
      {
        flag: '--force',
        message:
          'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
      },
    ],
  },
  {
    name: 'a value that is no boolean given to a boolean flag',
    argv: ['--force=maybe'],
    issues: [
      {
        flag: '--force',
        message:
          'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
      },
    ],
  },
  {
    name: 'a value given to the negated form of a boolean flag',
    argv: ['--no-force=true'],
    issues: [
      {
        flag: '--no-force',
        message:
          'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
      },
    ],
  },
  {
    name: 'a single-value flag given twice',
    argv: ['--reason', 'stale', '--reason', 'done'],
    issues: [
      { flag: '--reason', message: 'Give it once. Only a flag that takes a list can repeat.' },
    ],
  },
  {
    name: 'a single-value flag given by its long and then its short name',
    argv: ['--reason', 'stale', '-r', 'done'],
    issues: [{ flag: '-r', message: 'Give it once. Only a flag that takes a list can repeat.' }],
  },
  {
    name: 'a file flag given twice',
    argv: ['--reason-file', 'a.txt', '--reason-file', 'b.txt'],
    issues: [
      { flag: '--reason-file', message: 'Give it once. Only a flag that takes a list can repeat.' },
    ],
  },
  {
    name: 'a flag and its file flag together',
    argv: ['--reason', 'done', '--reason-file', 'reason.txt'],
    issues: [{ flag: '--reason', message: 'Give it or --reason-file, not both.' }],
  },
  {
    name: 'a short flag and its file flag together',
    argv: ['-r', 'done', '--reason-file', 'reason.txt'],
    issues: [{ flag: '-r', message: 'Give it or --reason-file, not both.' }],
  },
  {
    name: 'a value given to a boolean flag, and a later flag with no value',
    argv: ['--force=false', '--reason'],
    issues: [
      { flag: '--reason', message: "Give it a value. Write `''` after it to pass an empty value." },
      {
        flag: '--force',
        message:
          'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
      },
    ],
  },
  {
    name: 'a flag given twice, and text given to a number flag',
    argv: ['--force', '--force', '--max-count', 'many'],
    issues: [
      { flag: '--force', message: 'Give it once. Only a flag that takes a list can repeat.' },
      { flag: '--max-count', message: 'Give it a number, not `many`.' },
    ],
  },
  {
    name: 'the --json flag that gunshi keeps for itself, beside a flag with no value',
    argv: ['--json', '--size'],
    issues: [
      { flag: '--size', message: 'Give it one of `small`, `large`.' },
      { flag: '--json', message: 'The command takes no such flag.' },
    ],
  },
  { name: 'a flag alone', argv: ['--reason', 'done', '--force'], issues: [] },
  { name: 'a file flag alone', argv: ['--reason-file', 'reason.txt'], issues: [] },
  { name: 'a list flag given twice', argv: ['--labels', 'a', '--labels', 'b'], issues: [] },
  { name: 'an empty value', argv: ['--reason', ''], issues: [] },
  { name: 'the word --json after --', argv: ['--', '--json'], issues: [] },
])('it collects $issues for $name', (row) => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        reason: { type: 'string' },
        force: { type: 'boolean' },
        labels: { type: 'array', items: { type: 'string' } },
        maxCount: { type: 'integer' },
        size: { type: 'string', enum: ['small', 'large'] },
        address: { type: 'object' },
      },
    },
    { flags: { reason: { short: 'r', fromFile: true }, maxCount: { short: 'm' } } },
  );

  const tokens = parseArgs([...row.argv]);
  const resolved = resolveArgs(flags.args, tokens);

  const issues = collectFlagIssues(flags, {
    tokens,
    values: resolved.values,
    explicit: resolved.explicit,
    rest: resolved.rest,
    ...(resolved.error === undefined ? {} : { validationError: resolved.error }),
  });

  expect(issues).toStrictEqual([...row.issues]);
});
