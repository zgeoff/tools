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
