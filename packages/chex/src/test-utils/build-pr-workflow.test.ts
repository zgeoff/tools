import { expect, test } from 'bun:test';
import { buildPRWorkflow } from './build-pr-workflow.ts';

test('#buildPRWorkflow adds the job, with a timeout, ahead of the pr job', () => {
  const text = buildPRWorkflow('  build:\n    runs-on: ubuntu-latest');

  expect(text).toContain(
    '  build:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n  pr:\n    needs: [checks, build]',
  );
});
