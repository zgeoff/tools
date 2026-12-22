import { expect, test } from 'bun:test';
import { collectSharedChecks } from './collect-shared-checks.ts';

test.each([
  ['no command', undefined, []],
  ['a command that is no chex call', 'echo ok', []],
  ['a chex call that names a check', 'chex prose length', ['prose', 'length']],
  ['a bun x call of the package', 'bun x @zgeoff/chex@1.2.3 links', ['links']],
  ['a path to chex', './node_modules/.bin/chex uncommitted', ['uncommitted']],
  ['a command that only names chex as an argument', 'echo chex prose', []],
  ['a quoted chex command', '"chex" prose', ['prose']],
  ['a chex call after another command', 'bun run build && chex links', ['links']],
  ['a chex call after an assignment', 'CI=1 chex prose', ['prose']],
  ['an npx call with a flag', 'npx -y @zgeoff/chex prose', ['prose']],
  ['a quoted operator', 'echo "a && chex prose"', []],
  ['a chex call that names no check', 'chex init', []],
  ['a check that the repo configures', 'chex shell-scripts name-leaks', []],
  ['a shared check beside one that the repo configures', 'chex name-leaks prose', ['prose']],
])('#collectSharedChecks lists the checks of %s', (_, command, expected) => {
  expect(collectSharedChecks(command)).toStrictEqual(expected);
});
