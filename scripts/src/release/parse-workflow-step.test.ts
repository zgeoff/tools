import { expect, test } from 'bun:test';
import { parseWorkflowJob, parseWorkflowStep } from './parse-workflow-step.ts';

test('it returns the condition, action, inputs and env of the named step', () => {
  const text = [
    'jobs:',
    '  build:',
    '    steps:',
    '      - name: Greet',
    '        run: echo "hello"',
    '      - name: Brew',
    '        id: kettle',
    "        if: steps.kettle.outputs.hot == 'true'",
    '        uses: acme/brew-action@v2',
    '        with:',
    `          token: \${{ steps.token.outputs.token }}`,
    '          strong: true',
    '          cups: 2',
    '        env:',
    '          LEAF: green',
    '',
  ].join('\n');

  const step = parseWorkflowStep(text, 'build', 'Brew');

  expect(step).toStrictEqual({
    kind: 'parsed',
    step: {
      index: 1,
      id: 'kettle',
      condition: "steps.kettle.outputs.hot == 'true'",
      uses: 'acme/brew-action@v2',
      inputs: {
        token: `\${{ steps.token.outputs.token }}`,
        strong: 'true',
        cups: '2',
      },
      env: { LEAF: 'green' },
    },
  });
});

test('it returns no action, condition, inputs or env for a script step without them', () => {
  const text = [
    'jobs:',
    '  build:',
    '    steps:',
    '      - name: Greet',
    '        run: echo "hello"',
    '',
  ].join('\n');

  const step = parseWorkflowStep(text, 'build', 'Greet');

  expect(step).toStrictEqual({
    kind: 'parsed',
    step: {
      index: 0,
      id: null,
      condition: null,
      uses: null,
      inputs: {},
      env: {},
    },
  });
});

test('it reports a step the job lacks as missing', () => {
  const text = [
    'jobs:',
    '  build:',
    '    steps:',
    '      - name: Greet',
    '        run: echo "hello"',
    '',
  ].join('\n');

  const step = parseWorkflowStep(text, 'build', 'Pour');

  expect(step).toStrictEqual({
    kind: 'missing',
    message: 'the build job has no step named Pour',
  });
});

test('it reports a job with no steps as missing', () => {
  const text = ['jobs:', '  build:', '    runs-on: ubuntu-latest', ''].join('\n');
  const step = parseWorkflowStep(text, 'build', 'Brew');

  expect(step).toStrictEqual({
    kind: 'missing',
    message: 'the build job has no steps',
  });
});

test('it returns the environment and the action of each step of a job', () => {
  const text = [
    'jobs:',
    '  build:',
    '    environment: kitchen',
    '    steps:',
    '      - name: Greet',
    '        run: echo "hello"',
    '      - name: Brew',
    '        uses: acme/brew-action@v2',
    '',
  ].join('\n');

  expect(parseWorkflowJob(text, 'build')).toStrictEqual({
    kind: 'parsed',
    job: { environment: 'kitchen', stepActions: [null, 'acme/brew-action@v2'] },
  });
});

test('it returns no environment for a job without one', () => {
  const text = [
    'jobs:',
    '  build:',
    '    steps:',
    '      - name: Greet',
    '        run: echo',
    '',
  ].join('\n');

  expect(parseWorkflowJob(text, 'build')).toStrictEqual({
    kind: 'parsed',
    job: { environment: null, stepActions: [null] },
  });
});

test('it reports a job with no steps as missing', () => {
  const text = ['jobs:', '  build:', '    runs-on: ubuntu-latest', ''].join('\n');

  expect(parseWorkflowJob(text, 'build')).toStrictEqual({
    kind: 'missing',
    message: 'the build job has no steps',
  });
});
