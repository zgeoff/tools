import { expect, test } from 'bun:test';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { buildToolsPin } from '../../../scripts/src/repo-sync/build-tools-pin.ts';

function setupTest() {
  const files = {
    readText: () => Bun.file(new URL('pr-checks.yml', import.meta.url)).text(),
    readJobs: async (): Promise<Record<string, Record<string, unknown>>> => {
      const text = await files.readText();

      const caller: unknown = Bun.YAML.parse(text);

      if (!isRecord(caller) || !isRecord(caller['jobs'])) {
        throw new Error('pr-checks.yml holds no jobs');
      }

      const jobs: Record<string, Record<string, unknown>> = {};

      for (const [name, job] of Object.entries(caller['jobs'])) {
        if (!isRecord(job)) {
          throw new Error(`job ${name} is not a mapping`);
        }

        jobs[name] = job;
      }

      return jobs;
    },
  };

  return files;
}

test('it calls the shared checks and pr-gate workflows from zgeoff/tools at main', async () => {
  const ctx = setupTest();

  const jobs = await ctx.readJobs();

  expect(jobs['checks']?.['uses']).toBe('zgeoff/tools/.github/workflows/checks.yml@main');
  expect(jobs['pr']?.['uses']).toBe('zgeoff/tools/.github/workflows/pr-gate.yml@main');
});

test('it runs the pr job after every other job, always, and passes it the needs', async () => {
  const ctx = setupTest();

  const jobs = await ctx.readJobs();

  const others = Object.keys(jobs).filter((name) => name !== 'pr');

  expect(others.length).toBeGreaterThan(0);

  expect(jobs['pr']).toMatchObject({
    needs: others,
    if: 'always()',
    with: { needs: `\${{ toJSON(needs) }}` },
  });
});

test('it grants pull-requests write to the pr job alone', async () => {
  const ctx = setupTest();

  const jobs = await ctx.readJobs();

  const writers = Object.entries(jobs)
    .filter(
      ([, job]) => isRecord(job['permissions']) && job['permissions']['pull-requests'] === 'write',
    )
    .map(([name]) => name);

  expect(writers).toStrictEqual(['pr']);
});

test('it runs on pull requests and cancels the older run of the same workflow and ref', async () => {
  const ctx = setupTest();

  const text = await ctx.readText();

  const workflow: unknown = Bun.YAML.parse(text);

  expect(workflow).toMatchObject({
    on: { pull_request: null },
    concurrency: {
      group: `\${{ github.workflow }}-\${{ github.ref }}`,
      'cancel-in-progress': true,
    },
  });
});

test('it grants contents read to the workflow and actions read to the pr job', async () => {
  const ctx = setupTest();

  const text = await ctx.readText();

  const workflow: unknown = Bun.YAML.parse(text);

  expect(workflow).toMatchObject({
    permissions: { contents: 'read' },
    jobs: { pr: { permissions: { contents: 'read', 'pull-requests': 'write', actions: 'read' } } },
  });
});

test('it pins each call of a tools workflow to the commit with a main comment when repo-sync copies it', async () => {
  const ctx = setupTest();
  const commit = '3f9c2e1a7b0d4c6e8f1a2b3c4d5e6f7a8b9c0d1e';

  const text = await ctx.readText();

  const pinned = buildToolsPin(text, commit);

  expect(pinned.split('\n').filter((line) => line.includes('uses:'))).toStrictEqual([
    `    uses: zgeoff/tools/.github/workflows/checks.yml@${commit} # main`,
    `    uses: zgeoff/tools/.github/workflows/pr-gate.yml@${commit} # main`,
  ]);
});
