import { expect, test } from 'bun:test';
import { readWideRunRefusal } from './read-wide-run-refusal.ts';

function setupTest() {
  return {
    readRefusal: (args: readonly string[], environment: Record<string, string>) =>
      readWideRunRefusal({
        command: 'unit',
        args,
        repoRoot: '/repo',
        environment,
        probeFile: (path) => ['/repo/src/a.test.ts', '/repo/src/a.ts'].includes(path),
      }),
  };
}

test.each([
  [['src/a.test.ts'], {}],
  [['./src/a.test.ts', '--bail'], {}],
  [['/repo/src/a.test.ts'], {}],
  [[], { CI: 'true' }],
  [[], { CI: '1' }],
  [['src'], { RIG_ALLOW_WIDE_RUN: '1' }],
])('it lets rig unit %p go ahead given %p', (args, environment) => {
  expect(setupTest().readRefusal(args, environment)).toBeNull();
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
])('it refuses rig unit %p given %p', (args, environment) => {
  expect(setupTest().readRefusal(args, environment)).toStartWith(
    'You may be running in a small sandbox.',
  );
});
