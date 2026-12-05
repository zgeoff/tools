import { expect, test } from 'bun:test';
import { joinValueOptions } from './join-value-options.ts';

test.each([
  [
    ['-t', 'first', 'a.test.ts'],
    ['-t=first', 'a.test.ts'],
  ],
  [
    ['a.test.ts', '--test-name-pattern', 'first'],
    ['a.test.ts', '--test-name-pattern=first'],
  ],
  [['-t', 'a.test.ts'], ['-t=a.test.ts']],
  [
    ['a.test.ts', '--retry', '1'],
    ['a.test.ts', '--retry=1'],
  ],
  [
    ['--shard', '1/3', 'a.test.ts', '--parallel-delay', '0'],
    ['--shard=1/3', 'a.test.ts', '--parallel-delay=0'],
  ],
  [
    ['-t=first', 'a.test.ts'],
    ['-t=first', 'a.test.ts'],
  ],
  [
    ['a.test.ts', '--reporter-outfile'],
    ['a.test.ts', '--reporter-outfile'],
  ],
  [
    ['--seed', '--bail', 'a.test.ts'],
    ['--seed', '--bail', 'a.test.ts'],
  ],
  [
    ['a.test.ts', '-t', '-t'],
    ['a.test.ts', '-t=-t'],
  ],
  [
    ['a.test.ts', '--test-name-pattern', '--bail'],
    ['a.test.ts', '--test-name-pattern=--bail'],
  ],
  [
    ['--bail', 'a.test.ts'],
    ['--bail', 'a.test.ts'],
  ],
])('it joins the arguments %p into %p', (args, joined) => {
  expect(joinValueOptions(args)).toStrictEqual(joined);
});
