import { expect, test } from 'bun:test';
import oxlintConfigPaths from '@zgeoff/oxlint-config/std-helper-paths';
import { stdHelperPaths } from './std-helper-paths.ts';

test('it lists the same std helper paths as the oxlint config does', () => {
  expect(stdHelperPaths).toStrictEqual(oxlintConfigPaths);
});
