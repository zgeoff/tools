import { expect, test } from 'bun:test';
import { isBailRun, pickBailArgs } from './pick-bail-args.ts';

test.each([
  [[], {}, ['--bail']],
  [['--seed=1'], { CI: '0' }, ['--bail']],
  [[], { CI: 'true' }, []],
  [[], { RIG_ALLOW_WIDE_RUN: '1' }, []],
  [['--bail'], {}, []],
  [['--bail=3'], {}, []],
])('it picks %p given flags and the environment %p, returning %p', (flags, environment, bail) => {
  expect(pickBailArgs(flags, environment)).toStrictEqual(bail);
});

test.each([
  [[], {}, true],
  [[], { CI: 'true' }, false],
  [['--bail'], { CI: 'true' }, true],
  [['--bail=2'], {}, true],
  [['--seed=1'], { RIG_ALLOW_WIDE_RUN: '1' }, false],
])(
  'it decides given flags %p and the environment %p that a bail run is %p',
  (flags, environment, isBail) => {
    expect(isBailRun(flags, environment)).toBe(isBail);
  },
);
