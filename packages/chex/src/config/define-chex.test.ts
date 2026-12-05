import { expect, test } from 'bun:test';
import { defineChex } from './define-chex.ts';

test('it returns the config it is given', () => {
  const config = { nameLeaks: { folders: ['packages/kettle/src'], names: ['teapot'] } };

  expect(defineChex(config)).toBe(config);
});
