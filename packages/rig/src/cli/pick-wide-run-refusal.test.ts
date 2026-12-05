import { expect, test } from 'bun:test';
import { pickWideRunRefusal } from './pick-wide-run-refusal.ts';

function setupTest() {
  return {
    pickRefusal: (args: readonly string[], environment: Record<string, string>) =>
      pickWideRunRefusal({
        command: 'unit',
        args,
        repoRoot: '/repo',
        environment,
        trackedFiles: ['src/a.test.ts', 'src/a.ts', 'src/fixtures.test.ts/b.test.ts'],
      }),
  };
}

test.each([
  [['src/a.test.ts'], {}],
  [['src/a.test.ts', '-t=boils'], {}],
  [['./src/a.test.ts', '--bail', '--reporter-outfile=out.xml'], {}],
  [['/repo/src/a.test.ts'], {}],
  [[], { CI: 'true' }],
  [[], { CI: '1' }],
  [['src'], { RIG_ALLOW_WIDE_RUN: '1' }],
])('it lets rig unit %p go ahead given %p', (args, environment) => {
  expect(setupTest().pickRefusal(args, environment)).toBeNull();
});

test.each([
  [[], {}],
  [[], { CI: 'false' }],
  [[], { CI: '0' }],
  [[], { CI: '' }],
  [[], { RIG_ALLOW_WIDE_RUN: '0' }],
  [['--bail'], {}],
  [['src'], {}],
  [['a.test'], {}],
  [['src/a.ts'], {}],
  [['src/missing.test.ts'], {}],
  [['../repo/src/a.test.ts', '.'], {}],
  [['src/a.test.ts', 'src'], {}],
  [['src/fixtures.test.ts'], {}],
  [['./src/a.test.ts', '--reporter-outfile'], {}],
  [['-t', 'src/a.test.ts'], {}],
  [['-t=src/a.test.ts'], {}],
  [['src/a.test.ts', '--timings'], {}],
])('it refuses rig unit %p given %p', (args, environment) => {
  expect(setupTest().pickRefusal(args, environment)).toStartWith(
    'You may be running in a small sandbox.',
  );
});
