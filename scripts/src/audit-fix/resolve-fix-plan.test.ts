import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { HttpResponse, http } from 'msw';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import type { CommandResult } from '../ci/run-command.ts';
import {
  createFakeNpmRegistry,
  fakeNpmRegistryURL,
} from '../test-utils/create-fake-npm-registry.ts';
import { network } from '../test-utils/mocks/network.ts';
import { makePackageReleasesReader } from './make-package-releases-reader.ts';
import { resolveFixPlan } from './resolve-fix-plan.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-resolve-fix-plan-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const registry = createFakeNpmRegistry();

  network.use(...registry.handlers);

  const bunfigPath = join(directory, 'bunfig.toml');
  const lockfilePath = join(directory, 'bun.lock');
  const results: CommandResult[] = [];

  // Each run of bun records the bunfig.toml it would read.
  const runs: { readonly args: readonly string[]; readonly bunfig: string }[] = [];

  const resolve = () =>
    resolveFixPlan({
      flags: ['--ignore=GHSA-aaaa-bbbb-cccc'],
      bunfigPath,
      lockfilePath,
      fileSystem: nodeFileSystem,
      readPackageReleases: makePackageReleasesReader(fetch, fakeNpmRegistryURL),
      today: '2026-12-30',
      nowMs: Date.parse('2026-12-30T12:00:00.000Z'),
      runBun: async (args) => {
        runs.push({ args, bunfig: await readFile(bunfigPath, 'utf8').catch(() => '') });

        const result = results.shift();

        if (result === undefined) {
          throw new Error('bun ran more often than the test expects');
        }

        return result;
      },
    });

  return { bunfigPath, lockfilePath, registry, results, runs, resolve };
}

test('it excludes a young dependency that the gate blocked and runs the fix again with the exclude', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  ctx.registry.seed('@isaacs/nonrecursive-glob-match', {
    time: { '1.1.13': '2026-12-26T10:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' },
  });

  const plan = {
    fixes: [{ name: 'minimatch', from: '10.0.1', to: '10.2.4', newerThanMinimumReleaseAge: false }],
    blocked: [],
    unfixable: [],
  };

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)\nerror: @isaacs/nonrecursive-glob-match@^1.1.13 failed to resolve\n',
    },
    { exitCode: 0, stdout: `${JSON.stringify(plan)}\n`, stderr: '' },
  );

  const resolved = await ctx.resolve();

  expect({ resolved, runs: ctx.runs }).toStrictEqual({
    resolved: {
      plan,
      excludes: [
        {
          kind: 'dependency',
          name: '@isaacs/nonrecursive-glob-match',
          version: '1.2.0',
          range: '^1.1.13',
          publishedOn: '2026-12-28',
          agesPastGateOn: '2027-01-05',
        },
      ],
      expiredExcludes: [],
    },
    runs: [
      {
        args: ['audit', 'fix', '--json', '--ignore-scripts', '--ignore=GHSA-aaaa-bbbb-cccc'],
        bunfig: '[install]\nminimumReleaseAge = 604800\n',
      },
      {
        args: ['audit', 'fix', '--json', '--ignore-scripts', '--ignore=GHSA-aaaa-bbbb-cccc'],
        bunfig:
          '[install]\nminimumReleaseAge = 604800\n\n# @isaacs/nonrecursive-glob-match 1.2.0 (published 2026-12-28, matches ^1.1.13, which an audit fix needs) ages past the gate ~2027-01-05 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["@isaacs/nonrecursive-glob-match"]\n',
      },
    ],
  });
});

test('it excludes a second dependency that blocks the retry, and the third run sees both excludes', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  ctx.registry.seed('left-pad', { time: { '1.0.0': '2026-12-28T10:00:00.000Z' } });
  ctx.registry.seed('right-pad', { time: { '2.0.0': '2026-12-29T10:00:00.000Z' } });

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^2.0.0" found for specifier "right-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    { exitCode: 0, stdout: '{"fixes":[],"blocked":[],"unfixable":[]}\n', stderr: '' },
  );

  const resolved = await ctx.resolve();

  expect({
    names: resolved.excludes.map((exclude) => exclude.name),
    lastRun: ctx.runs.at(-1)?.bunfig,
  }).toStrictEqual({
    names: ['left-pad', 'right-pad'],
    lastRun:
      '[install]\nminimumReleaseAge = 604800\n\n# left-pad 1.0.0 (published 2026-12-28, matches ^1.0.0, which an audit fix needs) ages past the gate ~2027-01-05 — remove then (audit-fix)\n# right-pad 2.0.0 (published 2026-12-29, matches ^2.0.0, which an audit fix needs) ages past the gate ~2027-01-06 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["left-pad", "right-pad"]\n',
  });
});

test('it lists both young releases of two blocked ranges of a package, and writes one exclude dated by the release that ages past the gate last', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  // The retry locks both young releases, as bun does when two dependents need different majors.
  await writeFile(
    ctx.lockfilePath,
    '{\n  "lockfileVersion": 1,\n  "packages": {\n    "left-pad": ["left-pad@1.0.0", "", {}, "sha512-a"],\n    "other/left-pad": ["left-pad@2.0.0", "", {}, "sha512-b"],\n  },\n}\n',
  );

  ctx.registry.seed('left-pad', {
    time: { '1.0.0': '2026-12-29T10:00:00.000Z', '2.0.0': '2026-12-27T10:00:00.000Z' },
  });

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^2.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\nerror: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    { exitCode: 0, stdout: '{"fixes":[],"blocked":[],"unfixable":[]}\n', stderr: '' },
  );

  const resolved = await ctx.resolve();
  const bunfig = await readFile(ctx.bunfigPath, 'utf8');

  expect({ resolved, bunfig }).toStrictEqual({
    resolved: {
      plan: { fixes: [], blocked: [], unfixable: [] },
      excludes: [
        {
          kind: 'dependency',
          name: 'left-pad',
          version: '2.0.0',
          range: '^2.0.0',
          publishedOn: '2026-12-27',
          agesPastGateOn: '2027-01-04',
        },
        {
          kind: 'dependency',
          name: 'left-pad',
          version: '1.0.0',
          range: '^1.0.0',
          publishedOn: '2026-12-29',
          agesPastGateOn: '2027-01-06',
        },
      ],
      expiredExcludes: [],
    },
    bunfig:
      '[install]\nminimumReleaseAge = 604800\n\n# left-pad 1.0.0 (published 2026-12-29, matches ^1.0.0, which an audit fix needs) ages past the gate ~2027-01-06 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["left-pad"]\n',
  });
});

test('it accepts a young release that the fix plan updates to, beside the exclude for a blocked range of the same package', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  await writeFile(
    ctx.lockfilePath,
    '{\n  "lockfileVersion": 1,\n  "packages": {\n    "foo": ["foo@2.0.0", "", {}, "sha512-a"],\n    "other/foo": ["foo@1.1.0", "", {}, "sha512-b"],\n  },\n}\n',
  );

  ctx.registry.seed('foo', {
    time: { '1.1.0': '2026-12-28T10:00:00.000Z', '2.0.0': '2026-12-29T10:00:00.000Z' },
  });

  const plan = {
    fixes: [{ name: 'foo', from: '1.0.0', to: '2.0.0', newerThanMinimumReleaseAge: true }],
    blocked: [],
    unfixable: [],
  };

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.1.0" found for specifier "foo" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    { exitCode: 0, stdout: `${JSON.stringify(plan)}\n`, stderr: '' },
  );

  const resolved = await ctx.resolve();

  expect(resolved).toStrictEqual({
    plan,
    excludes: [
      {
        kind: 'dependency',
        name: 'foo',
        version: '1.1.0',
        range: '^1.1.0',
        publishedOn: '2026-12-28',
        agesPastGateOn: '2027-01-05',
      },
    ],
    expiredExcludes: [],
  });
});

test('it excludes a blocked first-party package for good, without a registry lookup', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "@zgeoff/std" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    { exitCode: 0, stdout: '{"fixes":[],"blocked":[],"unfixable":[]}\n', stderr: '' },
  );

  const resolved = await ctx.resolve();
  const bunfig = await readFile(ctx.bunfigPath, 'utf8');

  expect({ excludes: resolved.excludes, bunfig }).toStrictEqual({
    excludes: [{ kind: 'first-party', name: '@zgeoff/std' }],
    bunfig:
      '[install]\nminimumReleaseAge = 604800\n\n# @zgeoff/std is first-party, so the release-age gate never applies to it (audit-fix)\nminimumReleaseAgeExcludes = ["@zgeoff/std"]\n',
  });
});

test('it fails, and puts bunfig.toml back, when the exclude lets in a young release it does not list', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  await writeFile(
    ctx.lockfilePath,
    '{\n  "lockfileVersion": 1,\n  "packages": {\n    "left-pad": ["left-pad@1.0.0", "", {}, "sha512-a"],\n    "other/left-pad": ["left-pad@2.1.0", "", {}, "sha512-b"],\n  },\n}\n',
  );

  ctx.registry.seed('left-pad', {
    time: { '1.0.0': '2026-12-28T10:00:00.000Z', '2.1.0': '2026-12-29T10:00:00.000Z' },
  });

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    { exitCode: 0, stdout: '{"fixes":[],"blocked":[],"unfixable":[]}\n', stderr: '' },
  );

  const resolution = await ctx.resolve().catch(String);
  const bunfig = await readFile(ctx.bunfigPath, 'utf8');

  expect({ resolution, bunfig }).toStrictEqual({
    resolution:
      "Error: The audit fix locked left-pad@2.1.0, younger than the release-age gate (minimumReleaseAge, 604800 seconds), which only the exclude for another release of the same package let in. audit-fix opens no pull request that takes a young release it doesn't list.",
    bunfig: '[install]\nminimumReleaseAge = 604800\n',
  });
});

test('it puts bunfig.toml back when a retry fails for another reason', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  ctx.registry.seed('left-pad', { time: { '1.0.0': '2026-12-28T10:00:00.000Z' } });

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
    },
    { exitCode: 1, stdout: '', stderr: 'error: right-pad@^9.0.0 failed to resolve\n' },
  );

  const resolution = await ctx.resolve().catch(String);
  const bunfig = await readFile(ctx.bunfigPath, 'utf8');

  expect({ resolution, bunfig }).toStrictEqual({
    resolution:
      "Error: bun audit fix --json --ignore-scripts --ignore=GHSA-aaaa-bbbb-cccc exited 1 and printed no JSON.\nbun's stderr:\nerror: right-pad@^9.0.0 failed to resolve\n\nbun's stdout:\n",
    bunfig: '[install]\nminimumReleaseAge = 604800\n',
  });
});

test.each([
  [
    'the exclude does not lift the gate',
    (ctx: Awaited<ReturnType<typeof setupTest>>) => {
      ctx.registry.seed('left-pad', { time: { '1.0.0': '2026-12-28T10:00:00.000Z' } });
    },
    2,
    'bunfig.toml already excludes it from the gate',
  ],
  [
    'no version on the registry matches its range',
    (ctx: Awaited<ReturnType<typeof setupTest>>) => {
      ctx.registry.seed('left-pad', { time: { '0.9.0': '2026-01-01T10:00:00.000Z' } });
    },
    1,
    'no version on the npm registry with a publish time matches it',
  ],
  [
    'the registry answers with an error status',
    (ctx: Awaited<ReturnType<typeof setupTest>>) => {
      ctx.registry.seed('right-pad', { time: { '1.0.0': '2026-01-01T10:00:00.000Z' } });
    },
    1,
    'the npm registry answered its lookup with HTTP 404',
  ],
])(
  "it fails with the blocked package, its range, the gate and bun's stderr when %s",
  async (_title, seedRegistry, runs, reason) => {
    const ctx = await setupTest();

    await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

    seedRegistry(ctx);

    const stderr =
      'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n';

    ctx.results.push(...Array.from({ length: runs }, () => ({ exitCode: 1, stdout: '', stderr })));

    await expect(ctx.resolve()).rejects.toThrow(
      `An audit fix needs left-pad@^1.0.0, but the release-age gate (minimumReleaseAge, 604800 seconds) blocks every matching version, and audit-fix can't add a release-age exclude for it: ${reason}.\nbun's stderr:\n${stderr}`,
    );
  },
);

test("it fails with the blocked package and bun's stderr when the registry request fails", async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(http.get(`${fakeNpmRegistryURL}/left-pad`, () => HttpResponse.error()));

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr:
      'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /left-pad@\^1\.0\.0.*the npm registry request failed: .*\.\nbun's stderr:\nerror: No version matching "\^1\.0\.0" found for specifier "left-pad"/u,
  );
});

test("it fails with the blocked package and bun's stderr when the repo has no bunfig.toml", async () => {
  const ctx = await setupTest();

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr:
      'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
  });

  await expect(ctx.resolve()).rejects.toThrow(
    'An audit fix needs left-pad@^1.0.0, but the release-age gate (minimumReleaseAge, 604800 seconds) blocks every matching version, and audit-fix can\'t add a release-age exclude for it: this repo has no bunfig.toml to exclude it in.\nbun\'s stderr:\nerror: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
  );
});

test("it fails with bun's exit code and stderr when the fix plan is malformed", async () => {
  const ctx = await setupTest();

  ctx.results.push({
    exitCode: 1,
    stdout: '{}\n',
    stderr: 'error: left-pad@^9.0.0 failed to resolve\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /exited 1 and printed JSON that audit-fix can't read \(TypeError: bun audit fix --json has no fixes list\)\.\nbun's stderr:\nerror: left-pad@\^9\.0\.0 failed to resolve\n/u,
  );
});
