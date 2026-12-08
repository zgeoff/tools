import { expect, test } from 'bun:test';
import { parseArgs, resolveArgs } from 'gunshi';
import { buildGunshiFlags } from '../flags/build-gunshi-flags.ts';
import { collectFlagIssues } from './collect-flag-issues.ts';

test.each([
  {
    name: 'a value flag with no value',
    argv: ['--reason'],
    issues: [
      { flag: 'reason', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a file flag with no value',
    argv: ['--reason-file', '--force'],
    issues: [
      {
        flag: 'reason-file',
        message: "Give it a value. Write `''` after it to pass an empty value.",
      },
    ],
  },
  {
    name: 'a value given to a boolean flag',
    argv: ['--force=false'],
    issues: [
      {
        flag: 'force',
        message:
          'It takes no value. Write the flag alone to turn it on, or `--no-<flag>` to turn it off.',
      },
    ],
  },
  {
    name: 'a single-value flag given twice',
    argv: ['--reason', 'stale', '--reason', 'done'],
    issues: [
      { flag: 'reason', message: 'Give it once. Only a flag that takes a list can repeat.' },
    ],
  },
  {
    name: 'a single-value flag given by its long and its short name',
    argv: ['--reason', 'stale', '-r', 'done'],
    issues: [
      { flag: 'reason', message: 'Give it once. Only a flag that takes a list can repeat.' },
    ],
  },
  {
    name: 'a file flag given twice',
    argv: ['--reason-file', 'a.txt', '--reason-file', 'b.txt'],
    issues: [
      { flag: 'reason-file', message: 'Give it once. Only a flag that takes a list can repeat.' },
    ],
  },
  {
    name: 'a flag and its file flag together',
    argv: ['--reason', 'done', '--reason-file', 'reason.txt'],
    issues: [{ flag: 'reason', message: 'Give it or --reason-file, not both.' }],
  },
  {
    name: 'a short flag and its file flag together',
    argv: ['-r', 'done', '--reason-file', 'reason.txt'],
    issues: [{ flag: 'reason', message: 'Give it or --reason-file, not both.' }],
  },
  {
    name: 'a flag given by its short name with no value',
    argv: ['-r'],
    issues: [
      { flag: 'reason', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'two flags with no value, and a flag given twice',
    argv: ['--force', '--force', '--reason-file', '--reason'],
    issues: [
      {
        flag: 'reason-file',
        message: "Give it a value. Write `''` after it to pass an empty value.",
      },
      { flag: 'reason', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a value given to the negated form of a boolean flag',
    argv: ['--no-force=true'],
    issues: [
      {
        flag: 'force',
        message:
          'It takes no value. Write the flag alone to turn it on, or `--no-<flag>` to turn it off.',
      },
    ],
  },
  { name: 'a flag alone', argv: ['--reason', 'done', '--force'], issues: [] },
  { name: 'a file flag alone', argv: ['--reason-file', 'reason.txt'], issues: [] },
  { name: 'a list flag given twice', argv: ['--labels', 'a', '--labels', 'b'], issues: [] },
  { name: 'an empty value', argv: ['--reason', ''], issues: [] },
])('it collects $issues for $name', (row) => {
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
  const issues = collectFlagIssues(flags, { ...resolveArgs(flags.args, tokens), tokens });

  expect(issues).toStrictEqual([...row.issues]);
});
