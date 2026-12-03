import { expect, test } from 'bun:test';
import { collectSharedChecks } from './collect-shared-checks.ts';

test.each([
  ['no command', undefined, []],
  ['a command that is no chex call', 'echo ok', []],
  ['a chex call that names a check', 'chex prose length', ['prose', 'length']],
  ['a bun x call of the package', 'bun x @zgeoff/chex@1.2.3 links', ['links']],
  ['a path to chex', './node_modules/.bin/chex uncommitted', ['uncommitted']],
  ['a chex call that names no check', 'chex init', []],
])('#collectSharedChecks lists the checks of %s', (_, command, expected) => {
  expect(collectSharedChecks(command)).toStrictEqual(expected);
});
