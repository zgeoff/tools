import { expect, test } from 'bun:test';
import { collectFailedHookJobs } from './collect-failed-hook-jobs.ts';

test('it collects the name of each job that the summary marks as failed', () => {
  const output = [
    '✗ 2 failed · 1 passed · 1 skipped · 2.10s',
    '  ✓ chex-uncommitted      · 120ms       ',
    '  ✗ chex-lint             · 549ms       ',
    '  ○ chex-shell            · broken pipe',
    '  ✗ chex-format:check     · 18ms        ',
  ].join('\n');

  expect(collectFailedHookJobs(output)).toStrictEqual(['chex-lint', 'chex-format:check']);
});

test('it collects no job from a summary where each job passed', () => {
  const output = ['✓ 1 passed · 24ms', '  ✓ build-agent-hooks  · 1ms'].join('\n');

  expect(collectFailedHookJobs(output)).toStrictEqual([]);
});

test('it ignores the failed count on the summary line', () => {
  expect(collectFailedHookJobs('✗ 1 failed · 5 passed · 16 skipped · 12.31s\n')).toStrictEqual([]);
});

test('it ignores a failure marker that a passing job prints in its own output', () => {
  const output = ['  ✗ warning from a passing job', '✓ 1 passed · 24ms', '  ✓ lint · 1ms'].join(
    '\n',
  );

  expect(collectFailedHookJobs(output)).toStrictEqual([]);
});

test('it ignores a job output line with a dot separator above the summary', () => {
  const output = ['  ✗ warning · extra detail', '✓ 1 passed · 24ms', '  ✓ lint · 1ms'].join('\n');

  expect(collectFailedHookJobs(output)).toStrictEqual([]);
});

test('it keeps the whole name of a failed job whose name has a space', () => {
  const output = ['✗ 1 failed · 4ms', '  ✗ verify formatting · 4ms'].join('\n');

  expect(collectFailedHookJobs(output)).toStrictEqual(['verify formatting']);
});
