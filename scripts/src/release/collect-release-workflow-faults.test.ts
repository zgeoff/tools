import { expect, test } from 'bun:test';
import { collectReleaseWorkflowFaults } from './collect-release-workflow-faults.ts';

function setupTest() {
  interface WorkflowOptions {
    readonly environment?: string | null;
    readonly decideId?: string | null;
    readonly skipInput?: string | null;
    readonly decideAfterRelease?: boolean;
    readonly reportBeforeRelease?: boolean;
    readonly extraTagStep?: boolean;
    readonly mergeCondition?: string;
    readonly pickOutputs?: string;
    readonly omit?: string;
    readonly decideLines?: readonly string[];
    readonly decideRun?: string;
    readonly releaseUses?: string;
    readonly releaseLines?: readonly string[];
    readonly reportRun?: string;
  }

  const buildWorkflow = (options: WorkflowOptions = {}): string => {
    const environment = options.environment === undefined ? 'release' : options.environment;
    const decideId = options.decideId === undefined ? 'mode' : options.decideId;

    const skipInput =
      options.skipInput === undefined
        ? `\${{ steps.mode.outputs.skip-github-release }}`
        : options.skipInput;

    const decideAfterRelease = options.decideAfterRelease ?? false;
    const reportBeforeRelease = options.reportBeforeRelease ?? false;
    const extraTagStep = options.extraTagStep ?? false;

    const mergeCondition =
      options.mergeCondition ?? "steps.app-token.outputs.token != '' && inputs.merge == true";

    const pickOutputs = options.pickOutputs ?? `\${{ toJSON(steps.release.outputs) }}`;
    const omit = options.omit ?? '';

    const decide = [
      '      - name: Decide whether this run may tag',
      ...(decideId === null ? [] : [`        id: ${decideId}`]),
      ...(options.decideLines ?? []),
      `        run: ${options.decideRun ?? 'bun run --silent ci:pick-release-tag-mode'}`,
    ];

    const release = [
      '      - name: Run release-please',
      '        id: release',
      ...(options.releaseLines ?? []),
      `        uses: ${options.releaseUses ?? 'googleapis/release-please-action@abc123'}`,
      ...(skipInput === null
        ? []
        : ['        with:', `          skip-github-release: ${skipInput}`]),
    ];

    const report = [
      '      - name: Report a tag that names an untested commit',
      `        run: ${options.reportRun ?? 'bun run --silent ci:verify-release-tags'}`,
    ];

    const merge = [
      '      - name: Auto-merge release PRs',
      `        if: ${mergeCondition}`,
      '        run: bash merge-release-prs.sh',
    ];

    const extra = [
      '      - name: Tag the merged release',
      '        uses: googleapis/release-please-action@def456',
    ];

    const pick = [
      '      - name: Pick the release outputs',
      '        env:',
      `          RELEASE_OUTPUTS: ${pickOutputs}`,
      '        run: echo picked',
    ];

    const blocks = [
      ...(decideAfterRelease ? [] : [decide]),
      ...(reportBeforeRelease ? [report] : []),
      release,
      ...(decideAfterRelease ? [decide] : []),
      ...(reportBeforeRelease ? [] : [report]),
      merge,
      ...(extraTagStep ? [extra] : []),
      pick,
    ].filter((block) => omit === '' || block[0]?.includes(omit) !== true);

    return [
      'jobs:',
      '  release:',
      ...(environment === null ? [] : [`    environment: ${environment}`]),
      '    steps:',
      ...blocks.flat(),
      '',
    ].join('\n');
  };

  return { buildWorkflow };
}

test('it reports nothing for a release job in the expected order and shape', () => {
  const ctx = setupTest();

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow())).toBeEmpty();
});

test('it reports a release job outside the release environment', () => {
  const ctx = setupTest();

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ environment: null }))).toStrictEqual([
    'the release job must run in environment: release',
  ]);

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ environment: 'staging' }))).toStrictEqual(
    ['the release job must run in environment: release'],
  );
});

test.each([
  'Decide whether this run may tag',
  'Run release-please',
  'Auto-merge release PRs',
  'Report a tag that names an untested commit',
  'Pick the release outputs',
])('it reports the release job lacking the %s step', (step) => {
  const ctx = setupTest();

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ omit: step }))).toStrictEqual([
    `the release job has no step named ${step}`,
  ]);
});

test('it reports a decide step that runs after release-please', () => {
  const ctx = setupTest();

  expect(
    collectReleaseWorkflowFaults(ctx.buildWorkflow({ decideAfterRelease: true })),
  ).toStrictEqual(['Decide whether this run may tag must run before Run release-please']);
});

test('it reports a report step that runs before release-please', () => {
  const ctx = setupTest();

  expect(
    collectReleaseWorkflowFaults(ctx.buildWorkflow({ reportBeforeRelease: true })),
  ).toStrictEqual(['Report a tag that names an untested commit must run after Run release-please']);
});

test('it reports a decide step with another id', () => {
  const ctx = setupTest();

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ decideId: 'gate' }))).toStrictEqual([
    'Decide whether this run may tag must have id: mode',
  ]);

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ decideId: null }))).toStrictEqual([
    'Decide whether this run may tag must have id: mode',
  ]);
});

test('it reports a release-please step that ignores the gate', () => {
  const ctx = setupTest();
  const fault = `Run release-please must pass skip-github-release: \${{ steps.mode.outputs.skip-github-release }}`;

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ skipInput: null }))).toStrictEqual([
    fault,
  ]);

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ skipInput: 'false' }))).toStrictEqual([
    fault,
  ]);
});

test('it reports a second step on the release-please action', () => {
  const ctx = setupTest();

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow({ extraTagStep: true }))).toStrictEqual([
    '2 steps use googleapis/release-please-action, but only Run release-please may, so no step tags a commit newer than the tested one',
  ]);
});

test('it reports a release-please step that runs a script', () => {
  const ctx = setupTest();

  const text = ctx
    .buildWorkflow()
    .replace('        uses: googleapis/release-please-action@abc123\n', '');

  expect(collectReleaseWorkflowFaults(text)).toStrictEqual([
    'Run release-please must use googleapis/release-please-action',
  ]);
});

test('it reports another action in place of release-please', () => {
  const ctx = setupTest();

  expect(
    collectReleaseWorkflowFaults(ctx.buildWorkflow({ releaseUses: 'acme/release-action@abc123' })),
  ).toStrictEqual(['Run release-please must use googleapis/release-please-action']);
});

test.each([
  {
    title: 'a decide step with a condition',
    options: { decideLines: ['        if: false'] },
    fault: 'Decide whether this run may tag must run on every call, with no if:',
  },
  {
    title: 'a decide step that ignores its failure',
    options: { decideLines: ['        continue-on-error: true'] },
    fault: 'Decide whether this run may tag must not set continue-on-error',
  },
  {
    title: 'a release-please step with a condition',
    options: { releaseLines: ['        if: always()'] },
    fault: 'Run release-please must run on every call, with no if:',
  },
  {
    title: 'a decide step that runs another script',
    options: { decideRun: 'echo skip' },
    fault: 'Decide whether this run may tag must run ci:pick-release-tag-mode',
  },
  {
    title: 'a report step that runs another script',
    options: { reportRun: 'echo ok' },
    fault: 'Report a tag that names an untested commit must run ci:verify-release-tags',
  },
])('it reports $title', (row) => {
  const ctx = setupTest();

  expect(collectReleaseWorkflowFaults(ctx.buildWorkflow(row.options))).toStrictEqual([row.fault]);
});

test('it reports an auto-merge step that runs without an App token or with merge off', () => {
  const ctx = setupTest();
  const fault = 'Auto-merge release PRs must run only with an App token and merge on';

  expect(
    collectReleaseWorkflowFaults(ctx.buildWorkflow({ mergeCondition: 'inputs.merge == true' })),
  ).toStrictEqual([fault]);

  expect(
    collectReleaseWorkflowFaults(
      ctx.buildWorkflow({ mergeCondition: "steps.app-token.outputs.token != ''" }),
    ),
  ).toStrictEqual([fault]);
});

test('it reports an auto-merge step with no condition', () => {
  const ctx = setupTest();
  const text = ctx.buildWorkflow().replace(/ {8}if: steps\.app-token.*\n/u, '');

  expect(collectReleaseWorkflowFaults(text)).toStrictEqual([
    'Auto-merge release PRs must run only with an App token and merge on',
  ]);
});

test('it reports a pick step that reads other outputs than release-please', () => {
  const ctx = setupTest();

  expect(
    collectReleaseWorkflowFaults(
      ctx.buildWorkflow({ pickOutputs: `\${{ toJSON(steps.tag.outputs) }}` }),
    ),
  ).toStrictEqual([
    `Pick the release outputs must read RELEASE_OUTPUTS as \${{ toJSON(steps.release.outputs) }}`,
  ]);
});
