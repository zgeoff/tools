import { expect, test } from 'bun:test';
import { runReleaseWorkflowCheck } from './run-release-workflow-check.ts';

test('it prints each fault of the shared release workflow and returns 1', async () => {
  const output: string[] = [];
  const errors: string[] = [];

  const text = [
    'jobs:',
    '  release:',
    '    steps:',
    '      - name: Run release-please',
    '        uses: googleapis/release-please-action@abc123',
    '      - name: Auto-merge release PRs',
    '        run: bash merge-release-prs.sh',
    '',
  ].join('\n');

  const exitCode = await runReleaseWorkflowCheck({
    readWorkflow: () => Promise.resolve(text),
    writeOutput: (line) => {
      output.push(line);
    },
    writeError: (line) => {
      errors.push(line);
    },
  });

  expect(exitCode).toBe(1);

  expect(output).toStrictEqual([
    '.github/workflows/release-please.yml: the release job has no step named Decide whether this run may tag\n',
    '.github/workflows/release-please.yml: the release job has no step named Report a tag that names an untested commit\n',
    '.github/workflows/release-please.yml: the release job has no step named Pick the release outputs\n',
  ]);

  expect(errors).toBeEmpty();
});

test('it prints the read error and returns 2 when the workflow cannot be read', async () => {
  const output: string[] = [];
  const errors: string[] = [];

  const exitCode = await runReleaseWorkflowCheck({
    readWorkflow: () =>
      Promise.reject(new Error("ENOENT: no such file or directory, open 'release-please.yml'")),
    writeOutput: (line) => {
      output.push(line);
    },
    writeError: (line) => {
      errors.push(line);
    },
  });

  expect(exitCode).toBe(2);
  expect(output).toBeEmpty();

  expect(errors).toStrictEqual([
    "release-workflow: ENOENT: no such file or directory, open 'release-please.yml'\n",
  ]);
});

test('it prints nothing and returns 0 for a workflow with no fault', async () => {
  const output: string[] = [];
  const errors: string[] = [];

  const text = [
    'jobs:',
    '  release:',
    '    environment: release',
    '    steps:',
    '      - name: Decide whether this run may tag',
    '        id: mode',
    '        run: bun run --silent ci:pick-release-tag-mode',
    '      - name: Run release-please',
    '        uses: googleapis/release-please-action@abc123',
    '        with:',
    `          skip-github-release: \${{ steps.mode.outputs.skip-github-release }}`,
    '      - name: Report a tag that names an untested commit',
    '        run: bun run --silent ci:verify-release-tags',
    '      - name: Auto-merge release PRs',
    "        if: steps.app-token.outputs.token != '' && inputs.merge == true",
    '        run: bash merge-release-prs.sh',
    '      - name: Pick the release outputs',
    '        env:',
    `          RELEASE_OUTPUTS: \${{ toJSON(steps.release.outputs) }}`,
    '        run: echo picked',
    '',
  ].join('\n');

  const exitCode = await runReleaseWorkflowCheck({
    readWorkflow: () => Promise.resolve(text),
    writeOutput: (line) => {
      output.push(line);
    },
    writeError: (line) => {
      errors.push(line);
    },
  });

  expect(exitCode).toBe(0);
  expect(output).toBeEmpty();
  expect(errors).toBeEmpty();
});
