import { expect, test } from 'bun:test';
import { pickExtraArgs } from './pick-extra-args.ts';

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
    title: 'every word after the program for a command with quotes',
    command: ['oxlint', '-c', 'a b.json', 'x.ts'],
    script: "chex ci-only lint -- oxlint -c 'a b.json'",
    expected: ['-c', 'a b.json', 'x.ts'],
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
