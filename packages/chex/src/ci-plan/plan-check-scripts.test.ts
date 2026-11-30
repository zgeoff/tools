import { expect, test } from 'bun:test';
import { z } from 'zod';
import { laneNames, planCheckScripts } from './plan-check-scripts.ts';

test('it leaves check out of the standard list when the repo defines the script', () => {
  const plan = planCheckScripts({
    scripts: '  ',
    defined: ['audit', 'check', 'deadcode', 'format:check', 'lint', 'test', 'typecheck'],
    part: 'all',
    lane: '',
  });

  expect(plan).toStrictEqual({
    kind: 'planned',
    scripts: ['audit', 'deadcode', 'format:check', 'lint', 'typecheck', 'test'],
    static: ['audit', 'deadcode', 'format:check', 'lint', 'typecheck'],
    test: ['test'],
    lanes: [],
  });
});

test('it adds each lane script the repo defines to the standard list', () => {
  const plan = planCheckScripts({
    scripts: '',
    defined: [
      'audit',
      'deadcode',
      'format:check',
      'lint',
      'test',
      'test:host',
      'test:browser',
      'typecheck',
    ],
    part: 'all',
    lane: '',
  });

  expect(plan).toStrictEqual({
    kind: 'planned',
    scripts: [
      'audit',
      'deadcode',
      'format:check',
      'lint',
      'typecheck',
      'test',
      'test:browser',
      'test:host',
    ],
    static: ['audit', 'deadcode', 'format:check', 'lint', 'typecheck'],
    test: ['test'],
    lanes: ['browser', 'host'],
  });
});

test('it plans test:agent-sdk as a lane, so the test job runs test alone', () => {
  const plan = planCheckScripts({
    scripts: '',
    defined: [
      'audit',
      'deadcode',
      'format:check',
      'lint',
      'test',
      'test:agent-sdk',
      'test:e2e',
      'typecheck',
    ],
    part: 'all',
    lane: '',
  });

  expect(plan).toStrictEqual({
    kind: 'planned',
    scripts: [
      'audit',
      'deadcode',
      'format:check',
      'lint',
      'typecheck',
      'test',
      'test:e2e',
      'test:agent-sdk',
    ],
    static: ['audit', 'deadcode', 'format:check', 'lint', 'typecheck'],
    test: ['test'],
    lanes: ['e2e', 'agent-sdk'],
  });
});

test('it runs a listed test:crash in the test job, as crash names no lane', () => {
  const plan = planCheckScripts({
    scripts: 'test test:crash',
    defined: ['test', 'test:crash'],
    part: 'all',
    lane: '',
  });

  expect(plan).toStrictEqual({
    kind: 'planned',
    scripts: ['test', 'test:crash'],
    static: [],
    test: ['test', 'test:crash'],
    lanes: [],
  });
});

test('it sorts the listed scripts into static checks, tests and lanes', () => {
  const plan = planCheckScripts({
    scripts: 'lint test:e2e test test:slow check',
    defined: ['check', 'lint', 'test', 'test:e2e', 'test:slow'],
    part: 'all',
    lane: '',
  });

  expect(plan).toStrictEqual({
    kind: 'planned',
    scripts: ['lint', 'check', 'test', 'test:slow', 'test:e2e'],
    static: ['lint', 'check'],
    test: ['test', 'test:slow'],
    lanes: ['e2e'],
  });
});

test('it reports each listed script the repo does not define', () => {
  const plan = planCheckScripts({
    scripts: 'lint check test:e2e',
    defined: ['lint'],
    part: 'all',
    lane: '',
  });

  expect(plan).toStrictEqual({ kind: 'missing', missing: ['check', 'test:e2e'] });
});

test.each([
  ['static', '', ['lint', 'check']],
  ['test', '', ['test', 'test:slow']],
  ['lane', 'e2e', ['test:e2e']],
  ['lane', 'agent-sdk', ['test:agent-sdk']],
] as const)('it gives a public %s job only its own scripts', (part, lane, expected) => {
  const plan = planCheckScripts({
    scripts: 'lint test:e2e test test:agent-sdk test:slow check',
    defined: ['check', 'lint', 'test', 'test:agent-sdk', 'test:e2e', 'test:slow'],
    part,
    lane,
  });

  expect(plan).toStrictEqual({
    kind: 'planned',
    scripts: expected,
    static: ['lint', 'check'],
    test: ['test', 'test:slow'],
    lanes: ['e2e', 'agent-sdk'],
  });
});

test("it has one Lane step in the tools repo's private checks job for each lane it plans", async () => {
  const workflowText = await Bun.file(
    new URL('../../../../.github/workflows/bun-checks.yml', import.meta.url),
  ).text();

  const stepSchema = z.object({ name: z.string().optional() });
  const checksSchema = z.object({ steps: z.array(stepSchema) });

  const workflow = z
    .object({ jobs: z.object({ checks: checksSchema }) })
    .parse(Bun.YAML.parse(workflowText));

  const laneSteps = workflow.jobs.checks.steps
    .map((step) => step.name ?? '')
    .filter((name) => name.startsWith('Lane '));

  expect(laneSteps).toStrictEqual(laneNames.map((lane) => `Lane ${lane}`));
});
