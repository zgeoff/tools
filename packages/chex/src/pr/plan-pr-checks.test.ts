import { expect, test } from 'bun:test';
import { parsePrFlags } from './parse-pr-flags.ts';
import { planPrChecks } from './plan-pr-checks.ts';

test('it runs the title and body checks for a create with both', () => {
  const plan = planPrChecks(parsePrFlags('create', ['-t', 'feat: x', '-F', 'body.md']));

  expect(plan).toStrictEqual({
    kind: 'run',
    title: 'feat: x',
    body: { kind: 'file', path: 'body.md' },
  });
});

test.each([
  {
    case: 'no title',
    args: ['-F', 'body.md'],
    messages: ['pr create: add --title with the PR title, so that chex can check it'],
  },
  {
    case: 'no body',
    args: ['-t', 'feat: x'],
    messages: ['pr create: add --body-file with the PR body, or --body, so that chex can check it'],
  },
  {
    case: 'a fill flag',
    args: ['-t', 'feat: x', '-F', 'b.md', '--fill'],
    messages: [
      'pr create: --fill leaves the title or body out of what chex can read; drop it and write the text with --title and --body-file',
    ],
  },
  {
    case: 'a web flag and nothing else',
    args: ['--web'],
    messages: [
      'pr create: --web leaves the title or body out of what chex can read; drop it and write the text with --title and --body-file',
      'pr create: add --title with the PR title, so that chex can check it',
      'pr create: add --body-file with the PR body, or --body, so that chex can check it',
    ],
  },
])('it refuses a create with $case, naming the flag to add', (row) => {
  expect(planPrChecks(parsePrFlags('create', row.args))).toStrictEqual({
    kind: 'refused',
    messages: row.messages,
  });
});

test.each([
  { case: 'a title only', args: ['12', '-t', 'fix: x'], title: 'fix: x', body: undefined },
  {
    case: 'a body only',
    args: ['12', '--body', 'text'],
    title: undefined,
    body: { kind: 'text', text: 'text' },
  },
  {
    case: 'both',
    args: ['-t', 'fix: x', '-F', '-'],
    title: 'fix: x',
    body: { kind: 'stdin' },
  },
  { case: 'neither', args: ['12', '--add-label', 'bug'], title: undefined, body: undefined },
])('it plans an edit with $case to check only what it sets', (row) => {
  expect(planPrChecks(parsePrFlags('edit', row.args))).toStrictEqual({
    kind: 'run',
    title: row.title,
    body: row.body,
  });
});
