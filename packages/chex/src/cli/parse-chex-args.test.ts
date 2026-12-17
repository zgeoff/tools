import { expect, test } from 'bun:test';
import { parseChexArgs } from './parse-chex-args.ts';

test('it reads init alone as the init request', () => {
  expect(parseChexArgs(['init'])).toStrictEqual({ kind: 'init' });
});

test('it refuses init with an argument', () => {
  expect(parseChexArgs(['init', '--force'])).toStrictEqual({
    kind: 'refused',
    message: 'init takes no arguments',
  });
});

test('it reads ci-plan alone as the CI plan request', () => {
  expect(parseChexArgs(['ci-plan'])).toStrictEqual({ kind: 'ci-plan' });
});

test('it reads ci-plan --json as the JSON plan request', () => {
  expect(parseChexArgs(['ci-plan', '--json'])).toStrictEqual({ kind: 'ci-plan-json' });
});

test('it refuses ci-plan with an argument', () => {
  expect(parseChexArgs(['ci-plan', 'static'])).toStrictEqual({
    kind: 'refused',
    message: 'ci-plan takes no argument but --json',
  });
});

test('it refuses no words at all', () => {
  expect(parseChexArgs([])).toStrictEqual({ kind: 'refused', message: 'name a check to run' });
});

test('it reads several check names as several checks with no arguments, each once', () => {
  expect(parseChexArgs(['length', 'links', 'skill', 'links'])).toStrictEqual({
    kind: 'checks',
    names: ['length', 'links', 'skill'],
    args: [],
  });
});

test('it hands the words after one check name to that check', () => {
  expect(parseChexArgs(['workflows', '.github/workflows/pr.yml', 'links'])).toStrictEqual({
    kind: 'checks',
    names: ['workflows'],
    args: ['.github/workflows/pr.yml', 'links'],
  });
});

test('it hands the pr-body subcommand and its options to the check', () => {
  expect(
    parseChexArgs(['pr-body', 'tick-chex', '--body-file', 'body.md', '--passed']),
  ).toStrictEqual({
    kind: 'checks',
    names: ['pr-body'],
    args: ['tick-chex', '--body-file', 'body.md', '--passed'],
  });
});

test('it hands an option to the check that reads it', () => {
  expect(parseChexArgs(['commits', '--pushed-refs'])).toStrictEqual({
    kind: 'checks',
    names: ['commits'],
    args: ['--pushed-refs'],
  });
});

test('it refuses an unknown first word', () => {
  expect(parseChexArgs(['spelling'])).toStrictEqual({
    kind: 'refused',
    message: 'unknown check "spelling"',
  });
});

test('it refuses arguments after two check names', () => {
  expect(parseChexArgs(['prose', 'links', 'README.md'])).toStrictEqual({
    kind: 'refused',
    message: '"README.md" is no check name; arguments follow one check name alone',
  });
});

test('it refuses an argument to a check that takes none', () => {
  expect(parseChexArgs(['length', 'README.md'])).toStrictEqual({
    kind: 'refused',
    message: 'length takes no arguments, and got "README.md"',
  });
});

test('it hands an option with an inline value and a group of short options to the check whole', () => {
  expect(parseChexArgs(['workflows', '--profile=ci', '-qv'])).toStrictEqual({
    kind: 'checks',
    names: ['workflows'],
    args: ['--profile=ci', '-qv'],
  });
});

test('it reads a check name after -- as an argument, not a check', () => {
  expect(parseChexArgs(['prose', '--', 'links'])).toStrictEqual({
    kind: 'checks',
    names: ['prose'],
    args: ['--', 'links'],
  });
});

test('it reads ci-only with a check and a command after --', () => {
  expect(parseChexArgs(['ci-only', 'typecheck', '--', 'tsgo', '--filter', 'a'])).toStrictEqual({
    kind: 'ci-only',
    check: 'typecheck',
    command: ['tsgo', '--filter', 'a'],
  });
});

test.each([
  { argv: ['ci-only'], message: 'ci-only takes lint or typecheck' },
  { argv: ['ci-only', 'test'], message: 'ci-only takes lint or typecheck' },
  { argv: ['ci-only', 'lint'], message: 'ci-only takes the command to guard after --' },
  { argv: ['ci-only', 'lint', 'oxlint'], message: 'ci-only takes the command to guard after --' },
  { argv: ['ci-only', 'lint', '--'], message: 'ci-only takes the command to guard after --' },
])('it refuses ci-only $argv', (row) => {
  expect(parseChexArgs(row.argv)).toStrictEqual({ kind: 'refused', message: row.message });
});

test('it reads pr create with its flags as one pr request', () => {
  expect(parseChexArgs(['pr', 'create', '--title', 'feat: x', '-F', 'b.md'])).toStrictEqual({
    kind: 'pr',
    args: ['create', '--title', 'feat: x', '-F', 'b.md'],
  });
});

test('it reads pr edit as a pr request', () => {
  expect(parseChexArgs(['pr', 'edit', '12'])).toStrictEqual({
    kind: 'pr',
    args: ['edit', '12'],
  });
});

test.each([[['pr']], [['pr', 'merge']], [['pr', '--title', 'x']]])(
  'it refuses %p, since pr takes create or edit',
  (argv) => {
    expect(parseChexArgs(argv)).toStrictEqual({
      kind: 'refused',
      message: 'pr takes create or edit',
    });
  },
);
