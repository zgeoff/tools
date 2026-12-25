import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
import { HttpResponse, http } from 'msw';
import { makeOutageURLReader } from '../test-utils/make-outage-url-reader.ts';
import { makeStubToolsURLReader } from '../test-utils/make-stub-tools-url-reader.ts';
import { network } from '../test-utils/mocks/network.ts';
import { readCurlRetryPolicy } from '../test-utils/read-curl-retry-policy.ts';
import { readWorkflowSteps } from '../test-utils/read-workflow-steps.ts';
import {
  downloadStepScripts,
  isToolsURL,
  makeToolsFileReader,
  parseDownloadArgs,
  readURL,
  runDownloadStep,
  stepScriptSets,
} from './download-step-scripts.ts';
import type { StepScriptSet, URLOutcome } from './download-step-scripts.ts';
import { nodeFileSystem } from './node-file-system.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-download-step-scripts-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const source = join(directory, 'source');
  const destination = join(directory, 'destination');
  const readSourceFile = (path: string) => readFile(join(source, path), 'utf8');
  const workflowsDirectory = join(import.meta.dir, '../../../.github/workflows');

  // The scripts that a workflow's steps run, as the paths in their `"$RUNNER_TEMP/tools/..."`
  // commands, less the downloader itself.
  const readWorkflowScripts = async (workflow: string) => {
    const text = await readFile(join(workflowsDirectory, workflow), 'utf8');

    const paths = [
      ...text.matchAll(/"\$RUNNER_TEMP\/tools\/(?<path>scripts\/src\/[^"\s]+\.ts)"/gu),
    ].map((match) => match.groups?.['path'] ?? '');

    return [...new Set(paths)].filter((path) => path !== 'scripts/src/ci/download-step-scripts.ts');
  };

  return { source, destination, readSourceFile, readWorkflowScripts };
}

test('it writes each entry and every file it imports at its repo path under the destination', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.source, {
    'scripts/kettle/boil.ts': [
      "import { $ } from 'bun';",
      "import { readFile } from 'node:fs/promises';",
      "import type { Kettle } from './types.ts';",
      "import { pour } from '../../sync/cup/pour.ts';",
      '',
    ].join('\n'),
    'scripts/kettle/types.ts': 'export interface Kettle {}\n',
    'sync/cup/pour.ts': "export { fill as pour } from './fill.ts';\n",
    'sync/cup/fill.ts': 'export const fill = 1;\n',
    'scripts/kettle/whistle.sh': "#!/usr/bin/env bash\nimport './not-a-module.ts'\n",
  });

  const written = await downloadStepScripts({
    entries: ['scripts/kettle/boil.ts', 'scripts/kettle/whistle.sh'],
    destination: ctx.destination,
    readToolsFile: ctx.readSourceFile,
    writeFile: nodeFileSystem.writeText,
  });

  const fill = await readFile(join(ctx.destination, 'sync/cup/fill.ts'), 'utf8');

  expect(written).toStrictEqual([
    'scripts/kettle/boil.ts',
    'scripts/kettle/whistle.sh',
    'sync/cup/pour.ts',
    'sync/cup/fill.ts',
  ]);

  expect(fill).toBe('export const fill = 1;\n');
});

test('it downloads a file that two files import once', async () => {
  const ctx = await setupTest();

  const read: string[] = [];

  await writeTreeFiles(ctx.source, {
    'scripts/kettle/boil.ts': "import './shared.ts';\nimport './pour.ts';\n",
    'scripts/kettle/pour.ts': "import './shared.ts';\n",
    'scripts/kettle/shared.ts': 'export {};\n',
  });

  await downloadStepScripts({
    entries: ['scripts/kettle/boil.ts'],
    destination: ctx.destination,
    readToolsFile: (path) => {
      read.push(path);

      return ctx.readSourceFile(path);
    },
    writeFile: nodeFileSystem.writeText,
  });

  expect(read).toStrictEqual([
    'scripts/kettle/boil.ts',
    'scripts/kettle/shared.ts',
    'scripts/kettle/pour.ts',
  ]);
});

test('it reads the imports of a bin entry that starts with a shebang line', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.source, {
    'packages/kettle/src/cli.ts': "#!/usr/bin/env bun\nimport './boil.ts';\n",
    'packages/kettle/src/boil.ts': 'export {};\n',
  });

  const written = await downloadStepScripts({
    entries: ['packages/kettle/src/cli.ts'],
    destination: ctx.destination,
    readToolsFile: ctx.readSourceFile,
    writeFile: nodeFileSystem.writeText,
  });

  expect(written).toStrictEqual(['packages/kettle/src/cli.ts', 'packages/kettle/src/boil.ts']);
});

test('it refuses a step script that imports a package, which no caller installs', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.source, {
    'scripts/kettle/boil.ts': "import { match } from 'ts-pattern';\n",
  });

  const downloading = downloadStepScripts({
    entries: ['scripts/kettle/boil.ts'],
    destination: ctx.destination,
    readToolsFile: ctx.readSourceFile,
    writeFile: nodeFileSystem.writeText,
  });

  await expect(downloading).rejects.toThrow(
    'scripts/kettle/boil.ts imports the package ts-pattern, which a downloaded step script cannot install',
  );
});

test('it reads each file at the tools URL and doubles the wait after each passing fault', async () => {
  const answerURL = makeAnswerQueue<URLOutcome>([
    { kind: 'failed', reason: 'HTTP 503' },
    { kind: 'failed', reason: 'HTTP 429' },
    { kind: 'failed', reason: 'HTTP 503' },
    { kind: 'read', text: '// boil\n' },
  ]);

  const urls: string[] = [];
  const waits: number[] = [];

  const readToolsFile = makeToolsFileReader({
    toolsURL: 'https://raw.example/acme/tools/cafe12',
    attempts: 4,
    firstRetryDelayMs: 2000,
    readURL: (url) => {
      urls.push(url);

      return Promise.resolve(answerURL());
    },
    wait: (delayMs) => {
      waits.push(delayMs);

      return Promise.resolve();
    },
  });

  const text = await readToolsFile('scripts/kettle/boil.ts');

  expect({ text, urls, waits }).toStrictEqual({
    text: '// boil\n',
    urls: Array.from(
      { length: 4 },
      () => 'https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts',
    ),
    waits: [2000, 4000, 8000],
  });
});

test('it fails at once, with no wait, on a file the tools commit lacks', async () => {
  const waits: number[] = [];

  const readToolsFile = makeToolsFileReader({
    toolsURL: 'https://raw.example/acme/tools/cafe12',
    attempts: 3,
    firstRetryDelayMs: 2000,
    readURL: () => Promise.resolve({ kind: 'refused', reason: 'HTTP 404' }),
    wait: (delayMs) => {
      waits.push(delayMs);

      return Promise.resolve();
    },
  });

  await expect(readToolsFile('scripts/kettle/boil.ts')).rejects.toThrow(
    'could not download https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts: HTTP 404',
  );

  expect(waits).toStrictEqual([]);
});

test('it fails once every attempt meets a passing fault', async () => {
  const urls: string[] = [];

  const readToolsFile = makeToolsFileReader({
    toolsURL: 'https://raw.example/acme/tools/cafe12',
    attempts: 2,
    firstRetryDelayMs: 0,
    readURL: (url) => {
      urls.push(url);

      return Promise.resolve({ kind: 'failed', reason: 'HTTP 502' });
    },
    wait: () => Promise.resolve(),
  });

  await expect(readToolsFile('scripts/kettle/boil.ts')).rejects.toThrow('HTTP 502');

  expect(urls).toStrictEqual([
    'https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts',
    'https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts',
  ]);
});

test.each([
  [200, { kind: 'read', text: 'served' }],
  [404, { kind: 'refused', reason: 'HTTP 404' }],
  [429, { kind: 'failed', reason: 'HTTP 429' }],
  [503, { kind: 'failed', reason: 'HTTP 503' }],
])('it reads an HTTP %p answer as %p', async (status, expected) => {
  network.use(
    http.get('https://raw.example/acme/tools/cafe12/boil.ts', () =>
      HttpResponse.text('served', { status }),
    ),
  );

  const outcome: unknown = await readURL('https://raw.example/acme/tools/cafe12/boil.ts');

  expect(outcome).toStrictEqual(expected);
});

test('it reads a failed connection as a passing fault', async () => {
  network.use(
    http.get('https://raw.example/acme/tools/cafe12/boil.ts', () => HttpResponse.error()),
  );

  const outcome = await readURL('https://raw.example/acme/tools/cafe12/boil.ts');

  expect(outcome).toMatchObject({ kind: 'failed' });
});

test.each([
  ['a known set', ['paths-changed'], { kind: 'parsed', set: 'paths-changed' }],
  [
    'an unknown set',
    ['kettle'],
    {
      kind: 'refused',
      message: expect.stringMatching(/^usage: download-step-scripts\.ts <[a-z|-]*paths-changed/u),
    },
  ],
  [
    'a second set',
    ['paths-changed', 'paths-changed'],
    { kind: 'refused', message: expect.toStartWith('usage:') },
  ],
  [
    'an unknown option',
    ['paths-changed', '--unknown'],
    { kind: 'refused', message: expect.toStartWith("Unknown option '--unknown'") },
  ],
])('it reads %s from the arguments', (_label, args, expected) => {
  const parsed: unknown = parseDownloadArgs(args);

  expect(parsed).toStrictEqual(expected);
});

test.each([
  ['a commit sha', `https://raw.githubusercontent.com/acme/tools/${'a1'.repeat(20)}`, true],
  [
    'no commit, from a job context that lacks it',
    'https://raw.githubusercontent.com/acme/tools/',
    false,
  ],
  ['a branch in place of the commit', 'https://raw.githubusercontent.com/acme/tools/main', false],
  ['another host', `https://example.com/acme/tools/${'a1'.repeat(20)}`, false],
])('it reads a tools URL with %s as %p', (_label, url, expected) => {
  expect(isToolsURL(url)).toBe(expected);
});

test('it fails the step and downloads nothing when TOOLS_URL names no commit', async () => {
  const urls: string[] = [];
  const written: string[] = [];
  const output: string[] = [];

  const exitCode = await runDownloadStep({
    args: ['paths-changed'],
    env: { TOOLS_URL: 'https://raw.githubusercontent.com/acme/tools/', RUNNER_TEMP: '/runner' },
    readURL: (url) => {
      urls.push(url);

      return Promise.resolve({ kind: 'read', text: '' });
    },
    wait: () => Promise.resolve(),
    writeFile: (path) => {
      written.push(path);

      return Promise.resolve();
    },
    writeOutput: (text) => {
      output.push(text);
    },
    writeError: (text) => {
      output.push(text);
    },
  });

  expect(exitCode).toBe(1);
  expect(urls).toStrictEqual([]);
  expect(written).toStrictEqual([]);

  expect(output).toStrictEqual([
    "::error::the download needs TOOLS_URL, raw.githubusercontent.com/<owner>/<repo>/<commit sha>, and RUNNER_TEMP; TOOLS_URL is 'https://raw.githubusercontent.com/acme/tools/'\n",
  ]);
});

test('it fails the step and downloads nothing when the runner gives no RUNNER_TEMP', async () => {
  const urls: string[] = [];

  const exitCode = await runDownloadStep({
    args: ['paths-changed'],
    env: { TOOLS_URL: `https://raw.githubusercontent.com/acme/tools/${'a1'.repeat(20)}` },
    readURL: (url) => {
      urls.push(url);

      return Promise.resolve({ kind: 'read', text: '' });
    },
    wait: () => Promise.resolve(),
    writeFile: () => Promise.resolve(),
    writeOutput: () => {},
    writeError: () => {},
  });

  expect(exitCode).toBe(1);
  expect(urls).toStrictEqual([]);
});

test('it refuses an unknown set with the usage and downloads nothing', async () => {
  const urls: string[] = [];
  const errors: string[] = [];

  const exitCode = await runDownloadStep({
    args: ['kettle'],
    env: {
      TOOLS_URL: `https://raw.githubusercontent.com/acme/tools/${'a1'.repeat(20)}`,
      RUNNER_TEMP: '/runner',
    },
    readURL: (url) => {
      urls.push(url);

      return Promise.resolve({ kind: 'read', text: '' });
    },
    wait: () => Promise.resolve(),
    writeFile: () => Promise.resolve(),
    writeOutput: () => {},
    writeError: (text) => {
      errors.push(text);
    },
  });

  expect(exitCode).toBe(2);
  expect(urls).toStrictEqual([]);

  expect(errors).toStrictEqual([
    expect.stringMatching(/^usage: download-step-scripts\.ts <[a-z|-]*paths-changed/u),
  ]);
});

test('it downloads the set from the tools commit into the runner folder', async () => {
  const ctx = await setupTest();

  const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'a1'.repeat(20)}`;
  const root = join(import.meta.dir, '../../..');
  const output: string[] = [];

  const exitCode = await runDownloadStep({
    args: ['paths-changed'],
    env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
    readURL: makeStubToolsURLReader(toolsURL, root),
    wait: () => Promise.resolve(),
    writeFile: nodeFileSystem.writeText,
    writeOutput: (text) => {
      output.push(text);
    },
    writeError: (text) => {
      output.push(text);
    },
  });

  const downloaded = await Array.fromAsync(
    new Bun.Glob('**/*').scan({ cwd: join(ctx.destination, 'tools') }),
  );

  const contents = await Promise.all(
    downloaded.map((path) => readFile(join(ctx.destination, 'tools', path), 'utf8')),
  );

  const repoContents = await Promise.all(
    downloaded.map((path) => readFile(join(root, path), 'utf8')),
  );

  expect(exitCode).toBe(0);

  expect(downloaded).toIncludeAllMembers([
    'scripts/src/paths-changed/run-changed-files-step.ts',
    'scripts/src/paths-changed/match-changed-files.ts',
    'packages/chex/src/output/write-step-outputs.ts',
  ]);

  expect(contents).toStrictEqual(repoContents);
  expect(output).toStrictEqual([`downloaded ${downloaded.length} files from ${toolsURL}\n`]);
});

// raw.githubusercontent.com answered 503 for about 26 s in the main run that this test came from.
test('it downloads the whole set on the last attempt, after a passing fault of 63 seconds', async () => {
  const ctx = await setupTest();

  const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'a1'.repeat(20)}`;
  const root = join(import.meta.dir, '../../..');
  const outage = makeOutageURLReader(63_000, makeStubToolsURLReader(toolsURL, root));
  const waits: number[] = [];
  const output: string[] = [];
  const errors: string[] = [];

  const exitCode = await runDownloadStep({
    args: ['pick-tests'],
    env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
    readURL: outage.readURL,
    wait: (delayMs) => {
      waits.push(delayMs);

      return outage.wait(delayMs);
    },
    writeFile: nodeFileSystem.writeText,
    writeOutput: (text) => {
      output.push(text);
    },
    writeError: (text) => {
      errors.push(text);
    },
  });

  const downloaded = await Array.fromAsync(
    new Bun.Glob('**/*').scan({ cwd: join(ctx.destination, 'tools') }),
  );

  expect({ exitCode, waits, downloaded: downloaded.toSorted(), output, errors }).toStrictEqual({
    exitCode: 0,
    waits: [1000, 2000, 4000, 8000, 16_000, 32_000],
    downloaded: [
      'packages/chex/src/output/write-step-outputs.ts',
      'packages/chex/src/output/write-text-file.ts',
      'packages/rig/src/browser/remove-path.ts',
      'scripts/src/ci/node-file-system.ts',
      'scripts/src/ci/run-checked-command.ts',
      'scripts/src/ci/run-command.ts',
      'scripts/src/paths-changed/run-path-match.ts',
      'scripts/src/pick-tests/format-log-text.ts',
      'scripts/src/pick-tests/is-lockfile-or-toolchain-file.ts',
      'scripts/src/pick-tests/is-pin-only-change.ts',
      'scripts/src/pick-tests/parse-slow-tests.ts',
      'scripts/src/pick-tests/pick-slow-test-runs.ts',
      'scripts/src/pick-tests/pick-slow-tests.ts',
      'scripts/src/pick-tests/read-pick-base.ts',
      'scripts/src/pick-tests/read-push-facts.ts',
      'scripts/src/pick-tests/run-pick-step.ts',
    ],
    output: [`downloaded 16 files from ${toolsURL}\n`],
    errors: [],
  });
});

// curl exits with the last transfer's status, so without --fail-early a missing .bun-version
// passes the step. The jobs are listed, not read from the workflows, so a job that loses its
// bootstrap step and every trace of the download still fails here.
test('it gives each job that downloads from the tools commit one curl step, with --fail-early and --retry 6', async () => {
  const workflowsDirectory = join(import.meta.dir, '../../../.github/workflows');

  const workflows = await Array.fromAsync(new Bun.Glob('*.yml').scan({ cwd: workflowsDirectory }));

  const steps = await Promise.all(
    workflows.map(async (workflow) => {
      const text = await readFile(join(workflowsDirectory, workflow), 'utf8');

      return readWorkflowSteps(text).map((step) => ({ key: `${workflow} ${step.job}`, step }));
    }),
  );

  const downloadingJobs = [
    'audit-fix.yml audit-fix',
    'breaking-change.yml breaking-change',
    'bun-checks.yml checks',
    'bun-checks.yml static',
    'bun-checks.yml test',
    'bun-checks.yml test-lane',
    'checks.yml checks',
    'npm-publish.yml publish',
    'paths-changed.yml changes',
    'pick-tests.yml pick',
    'pr-body-check.yml pr-body',
    'pr-body-check.yml tick-chex',
    'pr-gate.yml checks',
    'pr-title-check.yml pr-title',
    'release-assets.yml attach',
    'release-please.yml release',
    'repo-sync-guard.yml hold',
    'repo-sync.yml alarm',
    'repo-sync.yml prepare',
    'repo-sync.yml sync',
  ];

  const jobsReadingTheTools = steps
    .flat()
    .filter(
      (keyed) =>
        keyed.step.envNames.includes('TOOLS_URL') ||
        (keyed.step.run ?? '').includes('$RUNNER_TEMP/tools/'),
    )
    .map((keyed) => keyed.key);

  const policies = Object.fromEntries(
    [...new Set([...downloadingJobs, ...jobsReadingTheTools])].map((job) => [
      job,
      steps
        .flat()
        .filter((keyed) => keyed.key === job && (keyed.step.run ?? '').startsWith('curl '))
        .map((keyed) => readCurlRetryPolicy(keyed.step.run ?? '')),
    ]),
  );

  expect(policies).toStrictEqual(
    Object.fromEntries(downloadingJobs.map((job) => [job, ['--fail-early, --retry 6']])),
  );
});

// The workflow files name the scripts their steps run, so a script that a step runs and a set
// lacks fails here, and so does a set entry that no step runs.
test.each<[StepScriptSet, string]>([
  ['checks', 'checks.yml'],
  ['pr-gate', 'pr-gate.yml'],
])('it lists in the %s set exactly the scripts that %s runs', async (set, workflow) => {
  const ctx = await setupTest();
  const run = await ctx.readWorkflowScripts(workflow);

  expect(run).not.toBeEmpty();
  expect([...stepScriptSets[set]].map(String).toSorted()).toStrictEqual(run.toSorted());
});

test.each<[StepScriptSet, string]>([
  ['checks', 'checks.yml'],
  ['pr-gate', 'pr-gate.yml'],
])(
  'it downloads the %s set with every script that %s runs, as its workflow runs the downloader',
  async (set, workflow) => {
    const ctx = await setupTest();

    const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'a1'.repeat(20)}`;
    const root = join(import.meta.dir, '../../..');
    const errors: string[] = [];

    const exitCode = await runDownloadStep({
      args: [set],
      env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
      readURL: makeStubToolsURLReader(toolsURL, root),
      wait: () => Promise.resolve(),
      writeFile: nodeFileSystem.writeText,
      writeOutput: () => {},
      writeError: (text) => {
        errors.push(text);
      },
    });

    const downloaded = await Array.fromAsync(
      new Bun.Glob('**/*').scan({ cwd: join(ctx.destination, 'tools') }),
    );

    expect({ exitCode, errors }).toStrictEqual({ exitCode: 0, errors: [] });

    const run = await ctx.readWorkflowScripts(workflow);

    expect(downloaded).toIncludeAllMembers(run);
  },
);

test('it downloads the pick-tests script with the path matcher it imports', async () => {
  const ctx = await setupTest();

  const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'b2'.repeat(20)}`;
  const root = join(import.meta.dir, '../../..');
  const output: string[] = [];

  const exitCode = await runDownloadStep({
    args: ['pick-tests'],
    env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
    readURL: makeStubToolsURLReader(toolsURL, root),
    wait: () => Promise.resolve(),
    writeFile: nodeFileSystem.writeText,
    writeOutput: (text) => {
      output.push(text);
    },
    writeError: (text) => {
      output.push(text);
    },
  });

  const downloaded = await Array.fromAsync(
    new Bun.Glob('**/*').scan({ cwd: join(ctx.destination, 'tools') }),
  );

  expect(exitCode).toBe(0);

  expect(downloaded).toIncludeAllMembers([
    'scripts/src/pick-tests/pick-slow-tests.ts',
    'scripts/src/pick-tests/read-push-facts.ts',
    'scripts/src/paths-changed/run-path-match.ts',
  ]);
});
