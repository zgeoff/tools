import { expect, test } from 'bun:test';
import { readWorkflowSteps } from './read-workflow-steps.ts';

test('it lists the steps of every job under their job, with an aliased run resolved', () => {
  const steps = readWorkflowSteps(`
jobs:
  boil:
    steps:
      - name: Fill
        env:
          KETTLE_URL: https://kettle.example
        run: &fill curl -fsSL -o water "$KETTLE_URL/water"
      - uses: actions/checkout@v6
  pour:
    steps:
      - name: Fill again
        run: *fill
`);

  expect(steps).toStrictEqual([
    {
      job: 'boil',
      name: 'Fill',
      run: 'curl -fsSL -o water "$KETTLE_URL/water"',
      envNames: ['KETTLE_URL'],
    },
    { job: 'boil', name: null, run: null, envNames: [] },
    {
      job: 'pour',
      name: 'Fill again',
      run: 'curl -fsSL -o water "$KETTLE_URL/water"',
      envNames: [],
    },
  ]);
});

test('it lists no steps for a workflow with no jobs', () => {
  expect(readWorkflowSteps('name: kettle\n')).toStrictEqual([]);
});
