import { expect, test } from 'bun:test';
import { isPlainObject } from './is-plain-object.ts';

test.each([[{}], [{ cup: 'tea' }], [Object.create(null)]])('it accepts %j', (value) => {
  expect(isPlainObject(value)).toBeTrue();
});

test.each([[null], [undefined], ['tea'], [['tea']], [new Map()]])('it refuses %p', (value) => {
  expect(isPlainObject(value)).toBeFalse();
});
