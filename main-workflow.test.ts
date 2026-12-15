import { expect, test } from 'bun:test';
import { z } from 'zod';

async function setupTest() {
  const step = z.object({ run: z.string().optional() });
  const needs = z.union([z.string(), z.array(z.string())]);
  const environment = z.union([z.string(), z.object({ name: z.string() })]);

  const job = z.object({
    needs: needs.transform((list) => (typeof list === 'string' ? [list] : list)).default([]),
    if: z.union([z.string(), z.boolean()]).optional(),
    environment: environment.transform((it) => (typeof it === 'string' ? it : it.name)).optional(),
    steps: z.array(step).default([]),
  });

  const workflow = z.object({ jobs: z.record(z.string(), job) });
  const rawWorkflow = z.object({ jobs: z.record(z.string(), z.unknown()) });

  const paths = [
    '.github/workflows/main.yml',
    '.github/workflows/pr.yml',
    '.github/workflows/npm-publish.yml',
    '.github/workflows/release-assets.yml',
  ];

  const workflows = [];

  for (const path of paths) {
    const text = await Bun.file(new URL(path, import.meta.url)).text();

    const parsed: unknown = Bun.YAML.parse(text);

    workflows.push({
      path,
      jobs: workflow.parse(parsed).jobs,
      rawJobs: rawWorkflow.parse(parsed).jobs,
    });
  }

  const ciText = await Bun.file(new URL('.github/ci.yml', import.meta.url)).text();

  const renovateText = await Bun.file(
    new URL('.github/workflows/renovate.yml', import.meta.url),
  ).text();

  const prText = await Bun.file(new URL('.github/workflows/pr.yml', import.meta.url)).text();
  const manifestJSON: unknown = await Bun.file(new URL('package.json', import.meta.url)).json();

  const dispatch = z.object({ types: z.array(z.string()) });
  const renovateSchema = z.object({ on: z.object({ repository_dispatch: dispatch.optional() }) });
  const gateJob = z.object({ uses: z.string() });
  const prGateSchema = z.object({ jobs: z.object({ pr: gateJob }) });
  const renovate = renovateSchema.parse(Bun.YAML.parse(renovateText));
  const prGate = prGateSchema.parse(Bun.YAML.parse(prText));

  return {
    renovateDispatchTypes: renovate.on.repository_dispatch?.types ?? [],
    prGateUses: prGate.jobs.pr.uses,
    workflows,
    main: workflows[0]?.jobs ?? {},
    publish: workflows[2]?.jobs ?? {},
    ci: z
      .object({
        scripts: z.array(z.string()),
        'slow-tests': z.record(z.string(), z.unknown()),
      })
      .parse(Bun.YAML.parse(ciText)),
    manifest: z.object({ scripts: z.record(z.string(), z.string()) }).parse(manifestJSON),

    // The jobs that follow the release: publish needs it, and republish runs a recovery dispatch.
    followers: ['publish', 'republish'],
  };
}

test('it runs every test lane script of the repo in the main run, and the unit tests in ci.yml', async () => {
  const ctx = await setupTest();

  const testScripts = Object.keys(ctx.manifest.scripts).filter(
    (name) => /^test(?::|$)/u.test(name) && name !== 'test:related',
  );

  const lanes = testScripts.filter((name) => name !== 'test');
  const runs = Object.values(ctx.main).flatMap((job) => job.steps.map((step) => step.run));

  expect(lanes).toIncludeAllMembers(['test:browser', 'test:e2e', 'test:host']);
  expect(runs).toIncludeAllMembers(lanes.map((name) => `bun run ${name}`));
  expect(ctx.ci.scripts).toContain('test');
});

test('it lists each job that runs after the picked tests as an always slow test in ci.yml', async () => {
  const ctx = await setupTest();

  const slowJobs = Object.entries(ctx.main)
    .filter(([name]) => name !== 'release' && !ctx.followers.includes(name))
    .filter(([, job]) => job.needs.includes('pick-tests'))
    .map(([name]) => name);

  expect(ctx.ci['slow-tests']).toStrictEqual(
    Object.fromEntries(slowJobs.map((name) => [name, 'always'])),
  );
});

test('it makes the release job wait for every other job of the main run', async () => {
  const ctx = await setupTest();

  const others = Object.keys(ctx.main).filter(
    (name) => name !== 'release' && !ctx.followers.includes(name),
  );

  expect(others).not.toBeEmpty();
  expect(ctx.main['release']?.needs).toIncludeAllMembers(others);
});

test('it runs the release job on a push only, after no job failed or was cancelled', async () => {
  const ctx = await setupTest();

  const condition = String(ctx.main['release']?.if).replaceAll(/\s+/gu, ' ').trim();

  // The whole condition, since a change of one operator turns a daily run into a release.
  expect(condition).toBe(
    `\${{ !cancelled() && github.event_name == 'push' && !contains(needs.*.result, 'failure') && !contains(needs.*.result, 'cancelled') }}`,
  );
});

test('it runs the release job in the release environment', async () => {
  const ctx = await setupTest();

  expect(ctx.main['release']?.environment).toBe('release');
});

test('it makes each publish job of the main run wait for the tarballs, and the recovery run on main only', async () => {
  const ctx = await setupTest();

  const condition = String(ctx.main['publish']?.if);

  expect(ctx.main['publish']?.needs).toIncludeAllMembers(['release', 'pack']);
  expect(condition).toInclude("needs.release.result == 'success'");
  expect(condition).toInclude("github.ref == 'refs/heads/main'");
  expect(condition).toInclude("github.event_name == 'workflow_dispatch'");
});

test('it installs nothing and runs no package code in the job that publishes', async () => {
  const ctx = await setupTest();

  const runs = (ctx.publish['publish']?.steps ?? []).flatMap((step) => step.run ?? []);

  const installs = runs.filter((run) =>
    /^\s*(?:bun\s+(?:install|run|x|add)|bunx|npx|npm\s+(?:ci|install|i|run|exec))\b/u.test(run),
  );

  expect(runs).not.toBeEmpty();
  expect(installs).toStrictEqual([]);
});

test('it reads the release credentials in jobs of the release environment only', async () => {
  const ctx = await setupTest();

  const credential = /RELEASE_APP_|RENOVATE_DISPATCH_TOKEN|dispatch-token/u;

  const leaks = ctx.workflows.flatMap((workflow) =>
    Object.entries(workflow.jobs)
      .filter(([name, job]) => {
        const raw = JSON.stringify(workflow.rawJobs[name]);

        return credential.test(raw) && job.environment !== 'release';
      })
      .map(([name]) => `${workflow.path}: ${name}`),
  );

  expect(leaks).toStrictEqual([]);
});

test('it starts Renovate on the event that the publish workflow sends', async () => {
  const ctx = await setupTest();

  const publishText = await Bun.file(
    new URL('.github/workflows/npm-publish.yml', import.meta.url),
  ).text();

  expect(publishText).toInclude('event_type=first-party-published');
  expect(ctx.renovateDispatchTypes).toContain('first-party-published');
});

test('it calls the pull-request gate at a pinned commit, never from the pull request own code', async () => {
  const ctx = await setupTest();

  expect(ctx.prGateUses).toMatch(
    /^zgeoff\/tools\/\.github\/workflows\/pr-gate\.yml@[0-9a-f]{40}$/u,
  );
});
