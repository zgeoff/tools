import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { makeStubToolsURLReader } from '../test-utils/make-stub-tools-url-reader.ts';
import { network } from '../test-utils/mocks/network.ts';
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

  return { source, destination, readSourceFile, readWorkflowScripts, workflowsDirectory };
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
  const waitsMs: number[] = [];

  const readToolsFile = makeToolsFileReader({
    toolsURL: 'https://raw.example/acme/tools/cafe12',
    firstRetryDelayMs: 2000,
    deadlineMs: 60_000,
    readNowMs: () => 0,
    readURL: (url) => {
      urls.push(url);

      return Promise.resolve(answerURL());
    },
    wait: (delayMs) => {
      waitsMs.push(delayMs);

      return Promise.resolve();
    },
  });

  const text = await readToolsFile('scripts/kettle/boil.ts');

  expect({ text, urls, waitsMs }).toStrictEqual({
    text: '// boil\n',
    urls: Array.from(
      { length: 4 },
      () => 'https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts',
    ),
    waitsMs: [2000, 4000, 8000],
  });
});

test('it fails at once, with no wait, on a file the tools commit lacks', async () => {
  const waitsMs: number[] = [];

  const readToolsFile = makeToolsFileReader({
    toolsURL: 'https://raw.example/acme/tools/cafe12',
    firstRetryDelayMs: 2000,
    deadlineMs: 60_000,
    readNowMs: () => 0,
    readURL: () => Promise.resolve({ kind: 'refused', reason: 'HTTP 404' }),
    wait: (delayMs) => {
      waitsMs.push(delayMs);

      return Promise.resolve();
    },
  });

  await expect(readToolsFile('scripts/kettle/boil.ts')).rejects.toThrow(
    'could not download https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts: HTTP 404',
  );

  expect(waitsMs).toStrictEqual([]);
});

test('it fails with the last fault, and no wait, when the next wait would pass the deadline', async () => {
  let nowMs = 0;
  const waitsMs: number[] = [];

  const readToolsFile = makeToolsFileReader({
    toolsURL: 'https://raw.example/acme/tools/cafe12',
    firstRetryDelayMs: 2000,
    deadlineMs: 10_000,
    readNowMs: () => nowMs,
    readURL: () => Promise.resolve({ kind: 'failed', reason: 'HTTP 503' }),
    wait: (delayMs) => {
      waitsMs.push(delayMs);

      nowMs += delayMs;

      return Promise.resolve();
    },
  });

  const reading = readToolsFile('scripts/kettle/boil.ts');

  await expect(reading).rejects.toThrow(
    'could not download https://raw.example/acme/tools/cafe12/scripts/kettle/boil.ts: HTTP 503',
  );

  expect(waitsMs).toStrictEqual([2000, 4000]);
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
    readNowMs: () => 0,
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
    readNowMs: () => 0,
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
    readNowMs: () => 0,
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
    readNowMs: () => 0,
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

test('it downloads a set whose host answers HTTP 503 five times before it serves the file', async () => {
  const ctx = await setupTest();

  const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'c3'.repeat(20)}`;
  let attemptCount = 0;
  let nowMs = 0;
  const waitsMs: number[] = [];

  network.use(
    http.get(`${toolsURL}/scripts/src/pr-checks/lint-pr-title.sh`, () => {
      attemptCount += 1;

      return attemptCount <= 5
        ? HttpResponse.text('busy', { status: 503 })
        : HttpResponse.text('# lint\n');
    }),
  );

  const exitCode = await runDownloadStep({
    args: ['pr-title-check'],
    env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
    readURL,
    wait: (delayMs) => {
      waitsMs.push(delayMs);

      nowMs += delayMs;

      return Promise.resolve();
    },
    readNowMs: () => nowMs,
    writeFile: nodeFileSystem.writeText,
    writeOutput: () => {},
    writeError: () => {},
  });

  const written = await readFile(
    join(ctx.destination, 'tools/scripts/src/pr-checks/lint-pr-title.sh'),
    'utf8',
  );

  expect({ exitCode, attemptCount, waitsMs, written }).toStrictEqual({
    exitCode: 0,
    attemptCount: 6,
    waitsMs: [2000, 4000, 8000, 16_000, 32_000],
    written: '# lint\n',
  });
});

test('it fails the step with the URL and status after six attempts that all meet HTTP 503', async () => {
  const ctx = await setupTest();

  const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'c3'.repeat(20)}`;
  let attemptCount = 0;
  let nowMs = 0;
  const waitsMs: number[] = [];

  network.use(
    http.get(`${toolsURL}/scripts/src/pr-checks/lint-pr-title.sh`, () => {
      attemptCount += 1;

      return HttpResponse.text('busy', { status: 503 });
    }),
  );

  const downloading = runDownloadStep({
    args: ['pr-title-check'],
    env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
    readURL,
    wait: (delayMs) => {
      waitsMs.push(delayMs);

      nowMs += delayMs;

      return Promise.resolve();
    },
    readNowMs: () => nowMs,
    writeFile: nodeFileSystem.writeText,
    writeOutput: () => {},
    writeError: () => {},
  });

  await expect(downloading).rejects.toThrow(
    `could not download ${toolsURL}/scripts/src/pr-checks/lint-pr-title.sh: HTTP 503`,
  );

  expect({ attemptCount, waitsMs }).toStrictEqual({
    attemptCount: 6,
    waitsMs: [2000, 4000, 8000, 16_000, 32_000],
  });
});

test('it stops retrying the step 90 s after it started, when each slow answer is HTTP 503', async () => {
  const ctx = await setupTest();

  const toolsURL = `https://raw.githubusercontent.com/acme/tools/${'c3'.repeat(20)}`;
  let attemptCount = 0;
  let nowMs = 0;
  const waitsMs: number[] = [];

  network.use(
    http.get(`${toolsURL}/scripts/src/pr-checks/lint-pr-title.sh`, () => {
      attemptCount += 1;
      nowMs += 20_000;

      return HttpResponse.text('busy', { status: 503 });
    }),
  );

  const downloading = runDownloadStep({
    args: ['pr-title-check'],
    env: { TOOLS_URL: toolsURL, RUNNER_TEMP: ctx.destination },
    readURL,
    wait: (delayMs) => {
      waitsMs.push(delayMs);

      nowMs += delayMs;

      return Promise.resolve();
    },
    readNowMs: () => nowMs,
    writeFile: nodeFileSystem.writeText,
    writeOutput: () => {},
    writeError: () => {},
  });

  await expect(downloading).rejects.toThrow(
    `could not download ${toolsURL}/scripts/src/pr-checks/lint-pr-title.sh: HTTP 503`,
  );

  expect({ attemptCount, waitsMs }).toStrictEqual({
    attemptCount: 4,
    waitsMs: [2000, 4000, 8000],
  });
});

// A host can set a long Retry-After, and curl then waits that long, so each step that downloads
// with retries needs a cap of its own; the job keeps the five minutes it had before the caps.
// curl fetches its URLs one after another, each with up to 63 s of retries.
test('it caps every step that downloads with retries above its retry windows, and gives each job five minutes beyond its caps', async () => {
  const ctx = await setupTest();

  const minutesSchema = z.union([z.number(), z.string()]).optional();

  const stepSchema = z.object({
    name: z.string().optional(),
    run: z.string().optional(),
    'timeout-minutes': minutesSchema,
  });

  const jobSchema = z.object({
    'timeout-minutes': minutesSchema,
    steps: z.array(stepSchema).optional(),
  });

  const workflowSchema = z.object({ jobs: z.record(z.string(), jobSchema) });

  const downloadPattern =
    /curl .*--retry|download-step-scripts|run-pinned-tool-step|ci:install-tool|run-check-tool-setup/u;

  const files = await Array.fromAsync(new Bun.Glob('*.yml').scan({ cwd: ctx.workflowsDirectory }));

  const texts = await Promise.all(
    files.map((file) => readFile(join(ctx.workflowsDirectory, file), 'utf8')),
  );

  const jobs = files.flatMap((file, index) => {
    const workflow = workflowSchema.parse(Bun.YAML.parse(texts[index] ?? ''));

    return Object.entries(workflow.jobs).map(([id, job]) => ({
      name: `${file} ${id}`,
      timeoutMinutes: job['timeout-minutes'],
      downloads: (job.steps ?? []).filter((step) => downloadPattern.test(step.run ?? '')),
    }));
  });

  const uncapped = jobs.flatMap((job) =>
    job.downloads
      .filter((step) => step['timeout-minutes'] === undefined)
      .map((step) => `${job.name}: ${step.name ?? step.run}`),
  );

  const tight = jobs
    .filter(
      (job) =>
        typeof job.timeoutMinutes === 'number' &&
        job.timeoutMinutes <
          5 + job.downloads.reduce((sum, step) => sum + Number(step['timeout-minutes'] ?? 0), 0),
    )
    .map((job) => job.name);

  const short = jobs.flatMap((job) =>
    job.downloads
      .filter(
        (step) =>
          /curl .*--retry/u.test(step.run ?? '') &&
          Number(step['timeout-minutes'] ?? 0) * 60 <
            63 * (step.run?.match(/ -o /gu) ?? []).length + 30,
      )
      .map((step) => `${job.name}: ${step.name ?? step.run}`),
  );

  expect({ uncapped, tight, short }).toStrictEqual({ uncapped: [], tight: [], short: [] });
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
      readNowMs: () => 0,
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
    readNowMs: () => 0,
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
