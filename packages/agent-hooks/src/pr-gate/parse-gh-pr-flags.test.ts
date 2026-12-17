import { expect, test } from 'bun:test';
import { parseShellCommands } from '../skill-gate/parse-shell-commands.ts';
import { parseGhPrFlags } from './parse-gh-pr-flags.ts';

function setupTest() {
  return {
    parseFlags: (text: string) =>
      parseGhPrFlags(
        (parseShellCommands(text, { withGuards: true }) ?? []).flatMap((command) => command.words),
      ),
  };
}

test.each([
  { text: '--title x', setsText: true },
  { text: '--title=x', setsText: true },
  { text: '-t x', setsText: true },
  { text: '-tx', setsText: true },
  { text: '--body x', setsText: true },
  { text: '-b x', setsText: true },
  { text: '--body-file f.md', setsText: true },
  { text: '-F f.md', setsText: true },
  { text: '--add-label bug', setsText: false },
  { text: '--add-reviewer someone --milestone v1', setsText: false },
  { text: '--base main', setsText: false },
  { text: '-- --title', setsText: false },
  { text: '12 --add-label "--title"', setsText: false },
  { text: '12 -l "--body" -a me', setsText: false },
  { text: '-dtx', setsText: true },
])('it reads $text as setting a title or body: $setsText', (row) => {
  const ctx = setupTest();

  expect(ctx.parseFlags(row.text).setsText).toBe(row.setsText);
});

test.each([
  { text: '--title x', repo: { kind: 'none' } },
  { text: '-R owner/name', repo: { kind: 'named', repo: 'owner/name' } },
  { text: '--repo owner/name', repo: { kind: 'named', repo: 'owner/name' } },
  { text: '--repo=owner/name', repo: { kind: 'named', repo: 'owner/name' } },
  { text: '-R=owner/name', repo: { kind: 'named', repo: 'owner/name' } },
  { text: '-Rowner/name', repo: { kind: 'named', repo: 'owner/name' } },
  { text: '-R "$TARGET"', repo: { kind: 'unknown' } },
  { text: '--repo', repo: { kind: 'unknown' } },
])('it reads $text as naming the repo $repo', (row) => {
  const ctx = setupTest();

  expect(ctx.parseFlags(row.text).repo).toStrictEqual(row.repo);
});

test.each([
  { text: '-dRother/repo -t x', repo: { kind: 'named', repo: 'other/repo' } },
  { text: '-d -R other/repo', repo: { kind: 'named', repo: 'other/repo' } },
  {
    text: 'https://github.com/other/repo/pull/12 -b x',
    repo: { kind: 'named', repo: 'github.com/other/repo' },
  },
  {
    text: '-b x -- https://github.com/other/repo/pull/12',
    repo: { kind: 'named', repo: 'github.com/other/repo' },
  },
  { text: '12 -b x', repo: { kind: 'none' } },
])('it reads $text as naming the repo $repo', (row) => {
  const ctx = setupTest();

  expect(ctx.parseFlags(row.text).repo).toStrictEqual(row.repo);
});

test.each([
  { text: '--help', asksHelp: true },
  { text: '-h', asksHelp: true },
  { text: '-dh', asksHelp: true },
  { text: '-tfresh', asksHelp: false },
  { text: '-t x', asksHelp: false },
  { text: '-- --help', asksHelp: false },
])('it reads $text as asking for help: $asksHelp', (row) => {
  const ctx = setupTest();

  expect(ctx.parseFlags(row.text).asksHelp).toBe(row.asksHelp);
});
