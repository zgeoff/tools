import { expect, test } from 'bun:test';
import { isBreakingTitle } from './is-breaking-title.ts';

test.each([
  ['feat!: drop add', true],
  ['feat(api)!: drop add', true],
  ['refactor(core/cli)!: rename a flag', true],
  ['feat: drop add', false],
  ['feat(api): drop add', false],
  ['feat: drop add!: now', false],
  ['Feat!: drop add', false],
  ['drop add!', false],
])('it reads the title %s as breaking: %s', (title, expected) => {
  expect(isBreakingTitle(title)).toBe(expected);
});
