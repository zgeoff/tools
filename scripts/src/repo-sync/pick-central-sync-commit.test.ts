import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { network } from '../test-utils/mocks/network.ts';
import {
  collectPassedCommits,
  pickCentralSyncCommit,
  writeCentralSyncCommit,
} from './pick-central-sync-commit.ts';

test('it collects the commit of each run that passed, newest first', () => {
  const ctx = setupTest();

  const runs = [
    ctx.buildRun({ head_sha: 'b'.repeat(40), conclusion: 'failure' }),
    ctx.buildRun({ head_sha: 'c'.repeat(40) }),
    ctx.buildRun({ head_sha: 'd'.repeat(40) }),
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
  const ctx = setupTest();

  expect(collectPassedCommits([ctx.buildRun(overrides)], 'example/tools')).toStrictEqual([]);
});

interface RunListingQuery {
  readonly page: number;
  readonly created: string | null;
}

function setupTest() {
  const repo = 'example/tools';
  let nextRunID = 1;

  const buildRun = (overrides: Record<string, unknown>) => ({
    id: nextRunID++,
    created_at: '2026-01-01T00:00:00Z',
    name: 'Main',
    event: 'push',
    head_branch: 'main',
    conclusion: 'success',
    head_sha: 'a'.repeat(40),
    head_repository: { full_name: repo },
    ...overrides,
  });

  const outputs: string[] = [];
  const logs: string[] = [];

  const runWithoutHandler = (commitsWithScript: readonly string[] = []) =>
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

  const runListing = (
    listRuns: (query: RunListingQuery) => unknown[],
    commitsWithScript: readonly string[] = [],
  ) => {
    network.use(
      http.get(
        'https://api.github.com/repos/example/tools/actions/workflows/main.yml/runs',
        (info) => {
          const params = new URL(info.request.url).searchParams;

          const query = { page: Number(params.get('page')), created: params.get('created') };

          return HttpResponse.json({ workflow_runs: listRuns(query) });
        },
      ),
    );

    return runWithoutHandler(commitsWithScript);
  };

  const run = (pages: unknown[][], commitsWithScript: readonly string[] = []) =>
    runListing((query) => pages[query.page - 1] ?? [], commitsWithScript);

  return { buildRun, outputs, logs, run, runListing, runWithoutHandler };
}

test('it writes the sha output of the newest passed run that holds the sync script', async () => {
  const ctx = setupTest();
  const sha = 'e'.repeat(40);

  const exitCode = await ctx.run([[ctx.buildRun({ head_sha: sha })]], [sha]);

  expect(exitCode).toBe(0);
  expect(ctx.outputs).toStrictEqual([`sha=${sha}\n`]);
});

test('it finds a passed run on a later page after a page of failed runs', async () => {
  const ctx = setupTest();
  const failed = ctx.buildRun({ conclusion: 'failure' });
  const sha = 'f'.repeat(40);

  const exitCode = await ctx.run([[failed, failed], [ctx.buildRun({ head_sha: sha })]], [sha]);

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${sha}\n`]]);
});

test('it skips a passed run whose commit lacks the sync script and takes the next one', async () => {
  const ctx = setupTest();
  const early = 'a'.repeat(40);
  const later = 'b'.repeat(40);

  const exitCode = await ctx.run(
    [[ctx.buildRun({ head_sha: later }), ctx.buildRun({ head_sha: early })]],
    [early],
  );

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${early}\n`]]);
});

test('it writes no sha, warns and exits 0 when no run qualifies', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run([[ctx.buildRun({ conclusion: 'failure' })]]);

  expect(exitCode).toBe(0);
  expect(ctx.outputs).toStrictEqual([]);

  expect(ctx.logs).toStrictEqual([
    '::warning::No Main push run on main has passed with the sync script in its commit, so nothing syncs.\n',
  ]);
});

test('it exits 1 and logs an error when GitHub fails to list the runs', async () => {
  const ctx = setupTest();

  network.use(
    http.get(
      'https://api.github.com/repos/example/tools/actions/workflows/main.yml/runs',
      () => new HttpResponse(null, { status: 503 }),
    ),
  );

  const exitCode = await ctx.runWithoutHandler();

  expect([exitCode, ctx.outputs, ctx.logs]).toStrictEqual([
    1,
    [],
    ['::error::Cannot list the runs of example/tools: 503\n'],
  ]);
});

test('it exits 1 and logs an error when a query past the listing limit returns no new run', async () => {
  const ctx = setupTest();

  const pages = Array.from({ length: 10 }, () =>
    Array.from({ length: 100 }, () => ctx.buildRun({})),
  );

  const exitCode = await ctx.run(pages);

  expect([exitCode, ctx.outputs, ctx.logs]).toStrictEqual([
    1,
    [],
    [
      '::error::The passed Main push runs of example/tools hold no commit with the sync script, and GitHub lists no older run\n',
    ],
  ]);
});

test('it finds a qualifying run beyond the 1000 runs that one listing holds', async () => {
  const ctx = setupTest();
  const sha = '9'.repeat(40);
  const oldestCreatedAt = '2025-06-01T00:00:00Z';

  const firstQuery = Array.from({ length: 1000 }, (_unused, index) =>
    ctx.buildRun({
      conclusion: 'success',
      created_at: index === 999 ? oldestCreatedAt : '2026-01-01T00:00:00Z',
    }),
  );

  const exitCode = await ctx.runListing(
    (query) => {
      if (query.created === null) {
        return firstQuery.slice((query.page - 1) * 100, query.page * 100);
      }

      return query.created === `<=${oldestCreatedAt}` && query.page === 1
        ? [ctx.buildRun({ head_sha: sha })]
        : [];
    },
    [sha],
  );

  expect([exitCode, ctx.outputs]).toStrictEqual([0, [`sha=${sha}\n`]]);
});
