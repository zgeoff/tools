import { expect, test } from 'bun:test';
import { buildPrGateMessage } from './build-pr-gate-message.ts';
import type { GhPrCommand } from './types.ts';

function setupTest() {
  const command: GhPrCommand = {
    subcommand: 'create',
    folder: '/work/repo',
    repo: { kind: 'none' },
    setsText: true,
    asksHelp: false,
  };

  const reason =
    'pr-gate: gh would open or edit the PR without checking its title and body, and CI fails the PR when either is wrong.';

  return { command, reason };
}

test('it prints the same command with gh pr create replaced, keeping every argument', () => {
  const ctx = setupTest();

  const message = buildPrGateMessage(
    "git push && gh pr create --title 'feat: add x' --body-file /tmp/b.md",
    [ctx.command],
    new Set([0]),
  );

  expect(message).toBe(
    `${ctx.reason} Run this instead, which checks them first and then runs gh with the same flags:\n\ngit push && bun x @zgeoff/chex pr create --title 'feat: add x' --body-file /tmp/b.md`,
  );
});

test('it replaces only the commands that the hook refuses', () => {
  const ctx = setupTest();

  const edit: GhPrCommand = {
    ...ctx.command,
    subcommand: 'edit',
    setsText: false,
    asksHelp: false,
  };

  const message = buildPrGateMessage(
    'gh pr edit 12 --add-label x && gh pr create --title t --body b',
    [edit, ctx.command],
    new Set([1]),
  );

  expect(message).toEndWith(
    'gh pr edit 12 --add-label x && bun x @zgeoff/chex pr create --title t --body b',
  );
});

test('it keeps a heredoc that writes the body file, and the folder it runs in', () => {
  const ctx = setupTest();
  const text = "cd /work/repo && cat > b.md <<'EOF'\nbody\nEOF\ngh pr create -t x -F b.md";
  const message = buildPrGateMessage(text, [ctx.command], new Set([0]));

  expect(message).toEndWith(
    "cd /work/repo && cat > b.md <<'EOF'\nbody\nEOF\nbun x @zgeoff/chex pr create -t x -F b.md",
  );
});

test('it names the replacement without a command to copy when a heredoc line looks like a gh command', () => {
  const ctx = setupTest();
  const text = "cat <<'EOF'\ngh pr create\nEOF\ngh pr create -t x -F b.md";

  expect(buildPrGateMessage(text, [ctx.command], new Set([0]))).toBe(
    `${ctx.reason} Run the same command with \`gh pr create\` or \`gh pr edit\` replaced by \`bun x @zgeoff/chex pr create\` or \`bun x @zgeoff/chex pr edit\`, and keep every argument.`,
  );
});

test('it names the replacement without a command to copy when the pattern matches a heredoc line and a command it does not refuse', () => {
  const ctx = setupTest();

  const text =
    'cat <<\'EOF\'\ngh pr create is a command\nEOF\ngh pr create -t x -b y --help\n"gh" pr create -t y -b x';

  const message = buildPrGateMessage(
    text,
    [{ ...ctx.command, asksHelp: true }, ctx.command],
    new Set([1]),
  );

  expect(message).toStartWith(`${ctx.reason} Run the same command with`);
});

test('it keeps the variables set before gh', () => {
  const ctx = setupTest();
  const message = buildPrGateMessage('GH_DEBUG=1 gh pr create -t x', [ctx.command], new Set([0]));

  expect(message).toEndWith('\n\nGH_DEBUG=1 bun x @zgeoff/chex pr create -t x');
});

test('it names the replacement without a command to copy when a heredoc line looks like a gh command and the real one is quoted', () => {
  const ctx = setupTest();
  const text = 'cat <<\'EOF\'\ngh pr create is a command\nEOF\n"gh" pr create -t x -b y';

  expect(buildPrGateMessage(text, [ctx.command], new Set([0]))).toStartWith(
    `${ctx.reason} Run the same command with`,
  );
});
