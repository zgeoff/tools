import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { HttpResponse, http } from 'msw';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import type { CommandResult } from '../ci/run-command.ts';
import { network } from '../test-utils/mocks/network.ts';
import { readPackageReleases } from './read-package-releases.ts';
import { resolveFixPlan } from './resolve-fix-plan.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-resolve-fix-plan-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const bunfigPath = join(directory, 'bunfig.toml');
  const results: CommandResult[] = [];

  // Each run of bun records the bunfig.toml it would read.
  const runs: { readonly args: readonly string[]; readonly bunfig: string }[] = [];

  const resolve = () =>
    resolveFixPlan({
      flags: ['--ignore=GHSA-aaaa-bbbb-cccc'],
      bunfigPath,
      fileSystem: nodeFileSystem,
      readPackageReleases,
      runBun: async (args) => {
        runs.push({ args, bunfig: await readFile(bunfigPath, 'utf8').catch(() => '') });

        const result = results.shift();

        if (result === undefined) {
          throw new Error('bun ran more often than the test expects');
        }

        return result;
      },
    });

  return { bunfigPath, results, runs, resolve };
}

test('it excludes a young dependency that the gate blocked and runs the fix again with the exclude', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(
    http.get('https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match', () => {
      const time = { '1.1.13': '2026-12-26T10:00:00.000Z', '1.2.0': '2026-12-28T10:00:00.000Z' };

      return HttpResponse.json({
        versions: Object.fromEntries(Object.keys(time).map((version) => [version, {}])),
        time,
      });
    }),
  );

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

test('it fails with the blocked package, its range and the gate when the exclude does not lift the gate', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(
    http.get('https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match', () => {
      const time = { '1.2.0': '2026-12-28T10:00:00.000Z' };

      return HttpResponse.json({
        versions: Object.fromEntries(Object.keys(time).map((version) => [version, {}])),
        time,
      });
    }),
  );

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)\nerror: @isaacs/nonrecursive-glob-match@^1.1.13 failed to resolve\n',
    },
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)\nerror: @isaacs/nonrecursive-glob-match@^1.1.13 failed to resolve\n',
    },
  );

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /^An audit fix needs @isaacs\/nonrecursive-glob-match@\^1\.1\.13, but the release-age gate \(minimumReleaseAge, 604800 seconds\) blocks every matching version, and audit-fix can't add a release-age exclude for it: bunfig\.toml already excludes it from the gate\./u,
  );
});

test('it fails with the blocked package when no version on the registry matches its range', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(
    http.get('https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match', () => {
      const time = { '1.0.0': '2026-01-01T10:00:00.000Z' };

      return HttpResponse.json({
        versions: Object.fromEntries(Object.keys(time).map((version) => [version, {}])),
        time,
      });
    }),
  );

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr:
      'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)\nerror: @isaacs/nonrecursive-glob-match@^1.1.13 failed to resolve\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /@isaacs\/nonrecursive-glob-match@\^1\.1\.13.*no version on the npm registry with a publish time matches it/u,
  );
});

test('it fails when the gate blocks a dependency and the repo has no bunfig.toml', async () => {
  const ctx = await setupTest();

  network.use(
    http.get('https://registry.npmjs.org/@isaacs%2fnonrecursive-glob-match', () => {
      const time = { '1.2.0': '2026-12-28T10:00:00.000Z' };

      return HttpResponse.json({
        versions: Object.fromEntries(Object.keys(time).map((version) => [version, {}])),
        time,
      });
    }),
  );

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr:
      'error: No version matching "^1.1.13" found for specifier "@isaacs/nonrecursive-glob-match" (blocked by minimum-release-age: 604800 seconds)\nerror: @isaacs/nonrecursive-glob-match@^1.1.13 failed to resolve\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /@isaacs\/nonrecursive-glob-match@\^1\.1\.13.*this repo has no bunfig\.toml to exclude it in/u,
  );
});

test('it writes one exclude for two blocked ranges of a package, dated by the release that ages past the gate last', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(
    http.get('https://registry.npmjs.org/left-pad', () => {
      const time = { '1.0.0': '2026-12-29T10:00:00.000Z', '2.0.0': '2026-12-27T10:00:00.000Z' };

      return HttpResponse.json({
        versions: Object.fromEntries(Object.keys(time).map((version) => [version, {}])),
        time,
      });
    }),
  );

  ctx.results.push(
    {
      exitCode: 1,
      stdout: '',
      stderr:
        'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\nerror: No version matching "^2.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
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
          version: '1.0.0',
          range: '^1.0.0',
          publishedOn: '2026-12-29',
          agesPastGateOn: '2027-01-06',
        },
      ],
    },
    bunfig:
      '[install]\nminimumReleaseAge = 604800\n\n# left-pad 1.0.0 (published 2026-12-29, matches ^1.0.0, which an audit fix needs) ages past the gate ~2027-01-06 — remove then (audit-fix)\nminimumReleaseAgeExcludes = ["left-pad"]\n',
  });
});

test('it fails with the blocked package when the npm registry answers with an error status', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(
    http.get('https://registry.npmjs.org/left-pad', () => new HttpResponse(null, { status: 404 })),
  );

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr:
      'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /left-pad@\^1\.0\.0.*the npm registry answered with an error status for it/u,
  );
});

test('it fails with the blocked package when the npm registry request fails', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.bunfigPath, '[install]\nminimumReleaseAge = 604800\n');

  network.use(http.get('https://registry.npmjs.org/left-pad', () => HttpResponse.error()));

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr:
      'error: No version matching "^1.0.0" found for specifier "left-pad" (blocked by minimum-release-age: 604800 seconds)\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /left-pad@\^1\.0\.0.*the npm registry request failed/u,
  );
});

test("it fails with bun's resolver message when the fix fails for another reason", async () => {
  const ctx = await setupTest();

  ctx.results.push({
    exitCode: 1,
    stdout: '',
    stderr: 'error: left-pad@^9.0.0 failed to resolve\n',
  });

  await expect(ctx.resolve()).rejects.toThrowWithMessage(
    Error,
    /exited 1 and printed no JSON\.\nbun's stderr:\nerror: left-pad@\^9\.0\.0 failed to resolve\n/u,
  );
});
