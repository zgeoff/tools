import { expect, test } from 'bun:test';
import { buildCriticalPathMinutes } from './build-critical-path-minutes.ts';

function setupTest() {
  const minuteMs = 60_000;

  const job = (name: string, startMinute: number, endMinute: number) => ({
    name,
    startedAtMs: startMinute * minuteMs,
    completedAtMs: endMinute * minuteMs,
  });

  return { job };
}

test('it adds the durations along the longest chain of needs', () => {
  const ctx = setupTest();

  const workflow = {
    jobs: {
      build: {},
      lint: { needs: 'build' },
      test: { needs: ['build'] },
      pr: { needs: ['lint', 'test'] },
    },
  };

  const minutes = buildCriticalPathMinutes(workflow, [
    ctx.job('build', 0, 2),
    ctx.job('lint', 2, 3),
    ctx.job('test', 2, 6),
    ctx.job('pr', 6, 7),
  ]);

  expect(minutes).toBe(7);
});

test('it counts a parallel job once, not summed with its sibling', () => {
  const ctx = setupTest();
  const workflow = { jobs: { first: {}, second: {} } };

  expect(
    buildCriticalPathMinutes(workflow, [ctx.job('first', 0, 4), ctx.job('second', 0, 3)]),
  ).toBe(4);
});

test('it maps the jobs of a reusable workflow to the caller job by its name', () => {
  const ctx = setupTest();

  const workflow = {
    jobs: {
      checks: { uses: './.github/workflows/checks.yml' },
      pr: { name: 'gate', needs: 'checks', uses: './.github/workflows/pr-gate.yml' },
    },
  };

  const minutes = buildCriticalPathMinutes(workflow, [
    ctx.job('checks / checks', 0, 4),
    ctx.job('gate / checks', 4, 5),
  ]);

  expect(minutes).toBe(5);
});

test('it maps a matrix job to the caller job by its prefix', () => {
  const ctx = setupTest();
  const workflow = { jobs: { test: {}, done: { needs: 'test' } } };

  const minutes = buildCriticalPathMinutes(workflow, [
    ctx.job('test (1)', 0, 3),
    ctx.job('test (2)', 1, 5),
    ctx.job('done', 5, 6),
  ]);

  expect(minutes).toBe(6);
});

test('it returns 0 for a workflow with no jobs and survives a needs cycle', () => {
  const ctx = setupTest();

  expect([
    buildCriticalPathMinutes({}, []),
    buildCriticalPathMinutes({ jobs: { first: { needs: 'second' }, second: { needs: 'first' } } }, [
      ctx.job('first', 0, 1),
      ctx.job('second', 1, 2),
    ]),
  ]).toStrictEqual([0, 2]);
});

test('it counts the time two reusable workflow jobs ran, not the gap between them', () => {
  const ctx = setupTest();
  const workflow = { jobs: { checks: { uses: './.github/workflows/checks.yml' } } };

  const minutes = buildCriticalPathMinutes(workflow, [
    ctx.job('checks / first', 0, 2),
    ctx.job('checks / second', 6, 8),
  ]);

  expect(minutes).toBe(4);
});
