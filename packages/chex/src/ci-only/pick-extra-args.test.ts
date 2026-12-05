import { expect, test } from 'bun:test';
import { canSeeCallerArgs, pickExtraArgs } from './pick-extra-args.ts';

test.each([
  {
    title: 'the words after a plain command',
    command: ['oxlint', '--fix', 'a.ts'],
    script: 'bun run build:rig && chex ci-only lint -- oxlint',
    expected: ['--fix', 'a.ts'],
  },
  {
    title: 'none when the caller adds nothing',
    command: ['tsrs', '--fast', '-p', '.'],
    script: 'chex ci-only typecheck -- tsrs --fast -p .',
    expected: [],
  },
  {
    title: 'none for a quoted config value that the caller did not type',
    command: ['oxlint', '--config', 'lint config.json'],
    script: 'chex ci-only lint -- oxlint --config "lint config.json"',
    expected: [],
  },
  {
    title: 'the words after a command with quotes',
    command: ['oxlint', '-c', 'a b.json', 'x.ts'],
    script: "chex ci-only lint -- oxlint -c 'a b.json'",
    expected: ['x.ts'],
  },
  {
    title: 'the words after the last chex ci-only, not the first',
    command: ['oxlint', 'x.ts'],
    script: 'chex ci-only typecheck -- tsgo && chex ci-only lint -- oxlint',
    expected: ['x.ts'],
  },
  {
    title: 'none for a command with shell syntax, which chex cannot count',
    command: ['oxlint', '--config', '/srv/kettle', 'x.ts'],
    script: 'chex ci-only lint -- oxlint --config "$PWD"',
    expected: [],
  },
  {
    title: 'every word after the program with no script text',
    command: ['oxlint', 'x.ts'],
    script: undefined,
    expected: ['x.ts'],
  },
])('it picks $title', (row) => {
  expect(pickExtraArgs(row.command, row.script)).toStrictEqual(row.expected);
});

test.each([
  { title: 'no script text', check: 'lint', script: undefined, expected: true },
  {
    title: 'a command of plain words',
    check: 'lint',
    script: 'chex ci-only lint -- oxlint --fix',
    expected: true,
  },
  {
    title: 'a chained command',
    check: 'typecheck',
    script: 'w=$(count) && chex ci-only typecheck -- tsrs --checkers $w && turbo run typecheck',
    expected: false,
  },
  {
    title: 'a later guard for another check',
    script: 'chex ci-only typecheck -- tsgo && chex ci-only lint -- oxlint',
    check: 'typecheck',
    expected: false,
  },
  {
    title: 'a script with no command after --',
    check: 'typecheck',
    script: 'chex ci-only typecheck',
    expected: false,
  },
])('it says whether chex sees the caller arguments for $title', (row) => {
  expect(canSeeCallerArgs(row.check, row.script)).toBe(row.expected);
});
