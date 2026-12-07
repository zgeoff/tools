import { expect, test } from 'bun:test';
import type { ArgSchema } from 'gunshi';
import { findFlagClash } from './find-flag-clash.ts';

test.each<{ clash: string; args: Record<string, ArgSchema>; message: string }>([
  {
    clash: 'a reserved flag name',
    args: { input: { type: 'string' } },
    message: 'takes the flag `--input`, which the CLI reserves.',
  },
  {
    clash: 'a reserved flag name in camel case',
    args: { inputFile: { type: 'string', toKebab: true } },
    message: 'takes the flag `--input-file`, which the CLI reserves.',
  },
  {
    clash: 'a positional with a reserved flag name',
    args: { human: { type: 'positional' } },
    message: 'names a positional `human`, which the CLI reserves for the flag `--human`.',
  },
  {
    clash: 'the reserved short flag',
    args: { hall: { type: 'string', short: 'h' } },
    message: 'gives `--hall` the short flag `-h`, which the CLI reserves.',
  },
  {
    clash: 'two flags with one short flag',
    args: { name: { type: 'string', short: 'n' }, nickname: { type: 'string', short: 'n' } },
    message: 'gives `--name` and `--nickname` the short flag `-n`.',
  },
  {
    clash: 'two flags that are one in kebab case',
    args: { dryRun: { type: 'boolean', toKebab: true }, 'dry-run': { type: 'boolean' } },
    message: 'takes the flag `--dry-run` twice.',
  },
  {
    clash: 'a flag that is the negated form of a boolean flag',
    args: { force: { type: 'boolean' }, 'no-force': { type: 'string' } },
    message: 'takes the flag `--no-force`, which turns `--force` off.',
  },
  {
    clash: 'a flag that is the negated form of a reserved flag',
    args: { 'no-help': { type: 'boolean' } },
    message: 'takes the flag `--no-help`, the `no-` form of `--help`, which the CLI reserves.',
  },
  {
    clash: 'a flag that is the negated form of a reserved flag that is no boolean',
    args: { 'no-input-file': { type: 'string' } },
    message:
      'takes the flag `--no-input-file`, the `no-` form of `--input-file`, which the CLI reserves.',
  },
  {
    clash: 'a camel-case flag that gunshi takes as written',
    args: { dryRun: { type: 'boolean' } },
    message: 'names the flag `dryRun`: name it `dry-run`, in kebab case.',
  },
])('it names $clash', (row) => {
  expect(findFlagClash(row.args)).toBe(row.message);
});

test.each<{ shape: string; args: Record<string, ArgSchema> }>([
  { shape: 'no flag', args: {} },
  {
    shape: 'flags with their own names and short flags',
    args: { name: { type: 'string', short: 'n' }, force: { type: 'boolean', short: 'f' } },
  },
  {
    shape: 'a flag that starts with `no-` beside a flag that is no boolean',
    args: { note: { type: 'string' }, 'no-note': { type: 'boolean' } },
  },
  {
    shape: 'a positional named in camel case',
    args: { cardNumber: { type: 'positional' } },
  },
])('it finds no clash for $shape', (row) => {
  expect(findFlagClash(row.args)).toBeUndefined();
});
