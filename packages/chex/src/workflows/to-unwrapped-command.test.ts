import { expect, test } from 'bun:test';
import { toUnwrappedCommand } from './to-unwrapped-command.ts';

function setupTest() {
  return { toUnwrappedCommand };
}

test.each([
  [
    ['systemctl', 'start', 'x'],
    ['systemctl', 'start', 'x'],
  ],
  [
    ['sudo', 'systemctl', 'start', 'x'],
    ['systemctl', 'start', 'x'],
  ],
  [
    ['sudo', '-E', 'systemctl', 'start', 'x'],
    ['systemctl', 'start', 'x'],
  ],
  [
    ['sudo', '-u', 'root', 'zpool', 'list'],
    ['zpool', 'list'],
  ],
  [
    ['sudo', 'env', 'A=1', 'zpool'],
    ['A=1', 'zpool'],
  ],
  [
    ['env', '-u', 'HOME', 'nice', '-n', '5', 'docker', 'build'],
    ['docker', 'build'],
  ],
  [
    ['echo', 'sudo', 'x'],
    ['echo', 'sudo', 'x'],
  ],
  [['sudo'], []],
])('#toUnwrappedCommand reads %p as %p', (words, expected) => {
  const ctx = setupTest();

  expect(ctx.toUnwrappedCommand(words)).toStrictEqual(expected);
});
