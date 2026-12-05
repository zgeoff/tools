import { expect, test } from 'bun:test';
import { pickPeakResetOutcome } from './pick-peak-reset-outcome.ts';

test('it runs no check and warns of nothing on a system without clear_refs', () => {
  const error = Object.assign(new Error('no such file or directory'), { code: 'ENOENT' });

  expect(pickPeakResetOutcome(error)).toStrictEqual({ kind: 'absent' });
});

test('it turns the check off with a warning that says why when clear_refs refuses the write', () => {
  const error = Object.assign(new Error('permission denied, open'), { code: 'EACCES' });

  expect(pickPeakResetOutcome(error)).toStrictEqual({
    kind: 'refused',
    warning:
      "rig: the per-test memory check is off in this test process, because writing to /proc/self/clear_refs failed (permission denied, open), and without it rig can't reset the peak memory mark before each test\n",
  });
});
