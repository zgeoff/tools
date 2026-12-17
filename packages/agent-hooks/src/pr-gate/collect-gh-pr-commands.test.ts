import { expect, test } from 'bun:test';
import { parseShellCommands } from '../skill-gate/parse-shell-commands.ts';
import { collectGhPrCommands } from './collect-gh-pr-commands.ts';

function setupTest() {
  return {
    collectFrom: (text: string) =>
      collectGhPrCommands(parseShellCommands(text, { withGuards: true }) ?? [], '/work/repo'),
  };
}

test('it finds a gh pr create after a heredoc that writes the body file', () => {
  const ctx = setupTest();

  const text = `cat > /tmp/body.md <<'EOF'
## Description

Run gh pr create to open it.
EOF
gh pr create --title 'feat: add x' --body-file /tmp/body.md`;

  expect(ctx.collectFrom(text)).toStrictEqual([
    {
      subcommand: 'create',
      folder: '/work/repo',
      repo: { kind: 'none' },
      setsText: true,
      asksHelp: false,
    },
  ]);
});

test('it follows a literal cd before the gh command', () => {
  const ctx = setupTest();

  expect(ctx.collectFrom('cd /work/other && gh pr create --title x --body y')).toStrictEqual([
    {
      subcommand: 'create',
      folder: '/work/other',
      repo: { kind: 'none' },
      setsText: true,
      asksHelp: false,
    },
  ]);
});

test('it follows a relative cd from the session folder', () => {
  const ctx = setupTest();

  expect(ctx.collectFrom('cd ../sibling && gh pr create --title x --body y')[0]?.folder).toBe(
    '/work/sibling',
  );
});

test('it finds a gh pr create after a git push', () => {
  const ctx = setupTest();

  expect(
    ctx.collectFrom('git push -u origin HEAD && gh pr create --title x --body y'),
  ).toStrictEqual([
    {
      subcommand: 'create',
      folder: '/work/repo',
      repo: { kind: 'none' },
      setsText: true,
      asksHelp: false,
    },
  ]);
});

test('it finds an edit that sets only a label as setting no text', () => {
  const ctx = setupTest();

  expect(ctx.collectFrom('gh pr edit 12 --add-label x')).toStrictEqual([
    {
      subcommand: 'edit',
      folder: '/work/repo',
      repo: { kind: 'none' },
      setsText: false,
      asksHelp: false,
    },
  ]);
});

test('it finds the repo that an edit names', () => {
  const ctx = setupTest();

  expect(ctx.collectFrom('gh pr edit 12 -R owner/repo --body-file f')).toStrictEqual([
    {
      subcommand: 'edit',
      folder: '/work/repo',
      repo: { kind: 'named', repo: 'owner/repo' },
      setsText: true,
      asksHelp: false,
    },
  ]);
});

test('it finds a gh command that follows variable assignments', () => {
  const ctx = setupTest();

  expect(ctx.collectFrom('GH_TOKEN=x gh pr create --title t --body b')).toHaveLength(1);
});

test.each([
  { case: 'an echo', text: 'echo "gh pr create --title x"' },
  { case: 'a quoted argument', text: 'git commit -m "run gh pr create next"' },
  { case: 'a heredoc body', text: "cat <<'EOF'\ngh pr create --title x\nEOF" },
  { case: 'chex pr create', text: 'bun x @zgeoff/chex pr create --title x --body y' },
  { case: 'another gh command', text: 'gh pr view 12 --json title' },
  { case: 'gh issue create', text: 'gh issue create --title x' },
  { case: 'text that does not parse', text: 'gh pr create --title "unclosed' },
])('it finds no gh pr command in $case', (row) => {
  const ctx = setupTest();

  expect(ctx.collectFrom(row.text)).toStrictEqual([]);
});

test('it leaves the folder unknown after a cd to a variable', () => {
  const ctx = setupTest();

  expect(
    ctx.collectFrom('cd "$WORKTREE" && gh pr create --title x --body y')[0]?.folder,
  ).toBeNull();
});

test('it leaves the folder unknown after a bare cd', () => {
  const ctx = setupTest();

  expect(ctx.collectFrom('cd && gh pr create --title x --body y')[0]?.folder).toBeNull();
});

test('it keeps a cd inside a subshell from moving the commands after it', () => {
  const ctx = setupTest();

  const folders = ctx
    .collectFrom(
      '(cd /work/other && gh pr create --title x --body y) && gh pr create --title x --body y',
    )
    .map((command) => command.folder);

  expect(folders).toStrictEqual(['/work/other', '/work/repo']);
});

test.each([
  {
    text: 'GH_REPO=other/repo gh pr create -t x -b y',
    repo: { kind: 'named', repo: 'other/repo' },
  },
  { text: 'GH_REPO="$R" gh pr create -t x -b y', repo: { kind: 'unknown' } },
  {
    text: 'GH_REPO=other/repo gh pr create -R own/repo -t x',
    repo: { kind: 'named', repo: 'own/repo' },
  },
])('it reads $text as naming the repo $repo', (row) => {
  const ctx = setupTest();

  expect(ctx.collectFrom(row.text).map((command) => command.repo)).toStrictEqual([row.repo]);
});

test('it leaves the folder unknown for a gh command that runs when a cd fails', () => {
  const ctx = setupTest();

  expect(
    ctx.collectFrom('cd no-such-dir || gh pr create -t x -b y').map((command) => command.folder),
  ).toStrictEqual([null]);
});
