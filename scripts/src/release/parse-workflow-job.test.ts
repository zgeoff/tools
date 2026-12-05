import { expect, test } from 'bun:test';
import { parseWorkflowJob } from './parse-workflow-job.ts';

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
