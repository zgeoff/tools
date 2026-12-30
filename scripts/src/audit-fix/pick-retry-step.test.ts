import { expect, test } from 'bun:test';
import { pickRetryStep } from './pick-retry-step.ts';

test.each([
  ['a run that passed', { exitCode: 0, stdout: '{}', stderr: '' }, [], { kind: 'done' as const }],
  [
    'a run that failed for another reason',
    { exitCode: 1, stdout: '', stderr: 'error: left-pad@^9.0.0 failed to resolve\n' },
    [],
    { kind: 'done' as const },
  ],
  [
    'a run the gate blocked',
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    ['qs'],
    {
      kind: 'exclude' as const,
      blocks: [{ name: 'left-pad', range: '^1.0.0', gateSeconds: 604_800 }],
    },
  ],
  [
    'a run the gate blocked on a package already excluded',
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    ['left-pad'],
    {
      kind: 'repeated' as const,
      block: { name: 'left-pad', range: '^1.0.0', gateSeconds: 604_800 },
    },
  ],
])('it picks the step after %s', (_title, run, excludedNames, step) => {
  expect(pickRetryStep(run, excludedNames)).toStrictEqual(step);
});
