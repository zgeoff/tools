import { expect, test } from 'bun:test';
import { createFakeGitHub } from '@zgeoff/testing/github';
import type { FakeGitHubOptions } from '@zgeoff/testing/github';
import { HttpResponse, http } from 'msw';
import { buildMockWorkflowRun } from '../test-utils/build-mock-workflow-run.ts';
import { network } from '../test-utils/mocks/network.ts';
import { stageFailure } from '../test-utils/stage-failure.ts';
import {
  collectPassedCommits,
  pickCentralSyncCommit,
  writeCentralSyncCommit,
} from './pick-central-sync-commit.ts';

test('it collects the commit of each run that passed, newest first', () => {
  const runs = [
    buildMockWorkflowRun({ head_sha: 'b'.repeat(40), conclusion: 'failure' }),
    buildMockWorkflowRun({ head_sha: 'c'.repeat(40) }),
    buildMockWorkflowRun({ head_sha: 'd'.repeat(40) }),
  ];

  expect(collectPassedCommits(runs, 'example/tools')).toStrictEqual([
    'c'.repeat(40),
    'd'.repeat(40),
  ]);
});

test('it picks the newest commit that holds the sync script', () => {
  const newest = 'c'.repeat(40);
  const older = 'd'.repeat(40);

  expect(pickCentralSyncCommit([newest, older], new Set([older]))).toBe(older);
});

test('it picks no commit when none holds the sync script', () => {
  expect(pickCentralSyncCommit(['c'.repeat(40)], new Set())).toBeNull();
});

test.each([
  ['another workflow', { name: 'Docs' }],
  ['a pull request run', { event: 'pull_request' }],
  ['a run of another branch', { head_branch: 'feature' }],
  ['a run that failed', { conclusion: 'failure' }],
  ['a run that was cancelled', { conclusion: 'cancelled' }],
  ['a run of a fork', { head_repository: { full_name: 'someone/tools' } }],
])('it skips %s', (_title, overrides) => {
  expect(collectPassedCommits([buildMockWorkflowRun(overrides)], 'example/tools')).toStrictEqual(
    [],
  );
});

function setupTest(options: FakeGitHubOptions = {}) {
  const github = createFakeGitHub(options);

  network.use(...github.handlers);

  const app = github.apps.seed({});

  // The token of a workflow job reads the runs of its own repo.
  const installation = github.installations.seed({
    appID: app.id,
    repos: ['example/tools'],
    permissions: { actions: 'read' },
  });

  github.tokens.seed({ token: 'ghs_read', installationID: installation.id });

  const outputs: string[] = [];
  const logs: string[] = [];

  const run = (commitsWithScript: readonly string[] = []) =>
    writeCentralSyncCommit({
      repo: 'example/tools',
      token: 'ghs_read',
      outputPath: '/out',
      fetch,
      probeRunScript: (commit) => Promise.resolve(commitsWithScript.includes(commit)),
      appendText: (_path, text) => {
        outputs.push(text);

        return Promise.resolve();
      },
      writeOutput: (text) => {
        logs.push(text);
      },
    });

  return { github, outputs, logs, run };
}

test('it writes the sha output of the newest passed run that holds the sync script', async () => {
  const ctx = setupTest();
  const older = 'd'.repeat(40);
  const newest = 'e'.repeat(40);

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: older,
    createdAt: '2026-01-01T00:00:00Z',
  });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: newest,
    createdAt: '2026-01-02T00:00:00Z',
  });

  const exitCode = await ctx.run([older, newest]);

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${newest}\n`]]);
});

test('it finds a run with the sync script on a later page after a page of runs without it', async () => {
  const ctx = setupTest({ maxPageSize: 1 });
  const older = 'f'.repeat(40);

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: older,
    createdAt: '2026-01-01T00:00:00Z',
  });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: 'b'.repeat(40),
    createdAt: '2026-01-02T00:00:00Z',
  });

  const exitCode = await ctx.run([older]);

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${older}\n`]]);
});

test('it finds a passed run on a later page after a page of failed runs', async () => {
  const ctx = setupTest({ maxPageSize: 1 });
  const older = 'f'.repeat(40);

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: older,
    createdAt: '2026-01-01T00:00:00Z',
  });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: 'b'.repeat(40),
    createdAt: '2026-01-02T00:00:00Z',
  });

  // The fake keeps failed runs out of the listing, so the first page is staged.
  network.use(
    http.get(
      'https://api.github.com/repos/example/tools/actions/workflows/main.yml/runs',
      () =>
        HttpResponse.json({
          workflow_runs: [
            buildMockWorkflowRun({
              id: 99,
              conclusion: 'failure',
              created_at: '2026-01-02T00:00:00Z',
            }),
          ],
        }),
      { once: true },
    ),
  );

  const exitCode = await ctx.run([older]);

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${older}\n`]]);

  expect(ctx.github.requests.map((request) => request.path)).toStrictEqual([
    expect.stringMatching(/[?&]page=2(?:&|$)/u),
  ]);
});

test('it skips a passed run whose commit lacks the sync script and takes the next one', async () => {
  const ctx = setupTest();
  const early = 'a'.repeat(40);

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: early,
    createdAt: '2026-01-01T00:00:00Z',
  });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha: 'b'.repeat(40),
    createdAt: '2026-01-02T00:00:00Z',
  });

  const exitCode = await ctx.run([early]);

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${early}\n`]]);
});

test('it writes no sha, warns and exits 0 when no run qualifies', async () => {
  const ctx = setupTest();
  const sha = 'a'.repeat(40);

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'failure',
    sha,
  });

  const exitCode = await ctx.run([sha]);

  expect([exitCode, ctx.outputs, ctx.logs]).toStrictEqual([
    0,
    [],
    [
      '::warning::No Main push run on main has passed with the sync script in its commit, so nothing syncs.\n',
    ],
  ]);
});

test('it exits 1 and logs an error when GitHub fails to list the runs', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });
  ctx.github.workflowRuns.seed({ repo: 'example/tools', name: 'Main', conclusion: 'success' });

  stageFailure(ctx.github, 'GET /repos/example/tools/actions/workflows/main.yml/runs', 503);

  const exitCode = await ctx.run();

  expect([exitCode, ctx.outputs, ctx.logs]).toStrictEqual([
    1,
    [],
    ['::error::Cannot list the runs of example/tools: 503\n'],
  ]);
});

test('it exits 1 and logs an error when a query past the listing limit returns no new run', async () => {
  const ctx = setupTest({ maxPageSize: 1 });

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  for (let count = 0; count < 10; count += 1) {
    ctx.github.workflowRuns.seed({
      repo: 'example/tools',
      name: 'Main',
      conclusion: 'success',
      createdAt: '2026-01-01T00:00:00Z',
    });
  }

  const exitCode = await ctx.run();

  expect([exitCode, ctx.outputs, ctx.logs]).toStrictEqual([
    1,
    [],
    [
      '::error::The passed Main push runs of example/tools hold no commit with the sync script, and GitHub lists no older run\n',
    ],
  ]);
});

test('it finds a qualifying run beyond the ten pages that one listing holds', async () => {
  const ctx = setupTest({ maxPageSize: 2 });
  const sha = '9'.repeat(40);

  ctx.github.repos.seed({ fullName: 'example/tools', private: true });

  ctx.github.workflowRuns.seed({
    repo: 'example/tools',
    name: 'Main',
    conclusion: 'success',
    sha,
    createdAt: '2025-06-01T00:00:00Z',
  });

  for (let day = 10; day < 30; day += 1) {
    ctx.github.workflowRuns.seed({
      repo: 'example/tools',
      name: 'Main',
      conclusion: 'success',
      createdAt: `2026-01-${day}T00:00:00Z`,
    });
  }

  const exitCode = await ctx.run([sha]);

  const queries = ctx.github.requests.map((request) => {
    const params = new URL(request.path, 'https://api.github.com').searchParams;

    return [params.get('created'), params.get('page')];
  });

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${sha}\n`]]);

  // GitHub lists no run past the tenth page, so the next query starts at the oldest run read.
  expect(queries.slice(9)).toStrictEqual([
    [null, '10'],
    ['<=2026-01-10T00:00:00Z', '1'],
  ]);
});
