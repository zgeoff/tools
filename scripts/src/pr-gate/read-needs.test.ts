import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { readNeeds } from './read-needs.ts';

function setupTest() {
  const validResults = {
    version: 1,
    checks: [{ id: 'docs', outcome: 'success' }],
    docs: 'passed',
    gitleaksCount: 1,
    gitleaks: [{ file: 'src/a.ts', startLine: 3, ruleId: 'generic-api-key', commit: 'abc123' }],
  };

  const files = new Map<string, string>();

  const outputs: string[] = [];
  const printed: string[] = [];

  const run = (
    jobResults: string,
    checkResults: string,
    writeFile?: (path: string) => Promise<void>,
  ) =>
    readNeeds({
      env: {
        JOB_RESULTS: jobResults,
        CHECK_RESULTS: checkResults,
        GITHUB_OUTPUT: '/o',
        RUNNER_TEMP: '/tmp/run',
      },
      writeFile: async (path, text) => {
        await writeFile?.(path);

        files.set(path, text);
      },
      appendOutput: (_path, text) => {
        outputs.push(text);

        return Promise.resolve();
      },
      writeOutput: (text) => {
        printed.push(text);
      },
    });

  const readOutput = (name: string) => {
    const line = outputs
      .join('')
      .split('\n')
      .find((entry) => entry.startsWith(`${name}=`));

    return line?.slice(name.length + 1);
  };

  const buildResults = (results: unknown = validResults) => JSON.stringify(results);

  return { validResults, files, printed, run, readOutput, buildResults };
}

test('it passes when every job succeeded and writes the results to a file', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run('["success","success"]', ctx.buildResults());

  expect({
    exitCode,
    verdict: ctx.readOutput('verdict'),
    resultsFile: ctx.readOutput('results-file'),
    file: ctx.files.get('/tmp/run/check-results.json'),
  }).toStrictEqual({
    exitCode: 0,
    verdict: 'pass',
    resultsFile: '/tmp/run/check-results.json',
    file: JSON.stringify(ctx.validResults),
  });
});

test('it passes a skipped job', async () => {
  const ctx = setupTest();

  await ctx.run('["success","skipped"]', ctx.buildResults());

  expect(ctx.readOutput('verdict')).toBe('pass');
});

test.each([
  ['a failed job', '["success","failure"]'],
  ['a cancelled job', '["cancelled"]'],
  ['an empty array', '[]'],
  ['invalid JSON', '[not json'],
  ['an empty string', ''],
  ['an object', '{"lint":"success"}'],
  ['null', 'null'],
  ['an unknown result', '["weird"]'],
  ['a result that is not a string', '[1]'],
])('it fails on %s, and never fails the step', async (_name, jobResults) => {
  const ctx = setupTest();

  const exitCode = await ctx.run(jobResults, ctx.buildResults());

  expect({ exitCode, verdict: ctx.readOutput('verdict') }).toStrictEqual({
    exitCode: 0,
    verdict: 'fail',
  });
});

type Results = ReturnType<typeof setupTest>['validResults'];

test.each<[string, (valid: Results) => unknown]>([
  ['an extra key', (valid) => ({ ...valid, extra: 1 })],
  [
    'an extra key of a finding',
    (valid) => ({ ...valid, gitleaks: [{ ...valid.gitleaks[0], secret: 'hunter2' }] }),
  ],
  [
    'a 2 MB string',
    (valid) => ({
      ...valid,
      gitleaks: [{ ...valid.gitleaks[0], file: 'a'.repeat(2_000_000) }],
    }),
  ],
  [
    'a control character in a file name',
    (valid) => ({ ...valid, gitleaks: [{ ...valid.gitleaks[0], file: 'a\nb' }] }),
  ],
  [
    'a command substitution in a commit',
    (valid) => ({ ...valid, gitleaks: [{ ...valid.gitleaks[0], commit: '$(id)' }] }),
  ],
  ['a wrong version', (valid) => ({ ...valid, version: 2 })],
  ['an unknown docs value', (valid) => ({ ...valid, docs: 'maybe' })],
  [
    'a string line number',
    (valid) => ({ ...valid, gitleaks: [{ ...valid.gitleaks[0], startLine: '3' }] }),
  ],
  ['an unknown outcome', (valid) => ({ ...valid, checks: [{ id: 'docs', outcome: 'ok' }] })],
])('it writes no results file for results with %s', async (_name, forge) => {
  const ctx = setupTest();

  await ctx.run('["success"]', ctx.buildResults(forge(ctx.validResults)));

  expect({
    resultsFile: ctx.readOutput('results-file'),
    files: [...ctx.files.keys()],
    warned: ctx.printed.join('').includes('::warning::'),
  }).toStrictEqual({ resultsFile: '', files: [], warned: true });
});

test('it prints no text from the job results beyond the four known words', async () => {
  const ctx = setupTest();

  await ctx.run(String.raw`["\n::error::x"]`, '');

  const commands = ctx.printed
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('::'));

  expect(commands).toStrictEqual([
    '::warning::the checks job wrote no results, so the gate has none to post',
  ]);
});

test('it still writes the verdict, and warns, when the results file cannot be written', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.run('["success"]', ctx.buildResults(), () =>
    Promise.reject(new Error('EACCES: permission denied')),
  );

  expect({
    exitCode,
    verdict: ctx.readOutput('verdict'),
    resultsFile: ctx.readOutput('results-file'),
    warning: ctx.printed.join('').includes('::warning::the gate could not write the results file'),
  }).toStrictEqual({ exitCode: 0, verdict: 'pass', resultsFile: '', warning: true });
});

test('it warns and writes an empty results file when the checks job wrote no results', async () => {
  const ctx = setupTest();

  await ctx.run('["success"]', '');

  expect({
    resultsFile: ctx.readOutput('results-file'),
    warning: ctx.printed.join('').includes('::warning::the checks job wrote no results'),
  }).toStrictEqual({ resultsFile: '', warning: true });
});

test('it rejects results whose finding count is below the findings it lists', async () => {
  const ctx = setupTest();

  await ctx.run('["success"]', ctx.buildResults({ ...ctx.validResults, gitleaksCount: 0 }));

  expect(ctx.readOutput('results-file')).toBe('');
});

test('it writes the verdict and the results file when run as a script', async () => {
  const ctx = setupTest();

  const run = await createScriptRun(join(import.meta.dir, 'read-needs.ts'));

  const outputPath = join(run.directory, 'output');

  const result = await run.runScript({
    JOB_RESULTS: '["success"]',
    CHECK_RESULTS: ctx.buildResults(),
    GITHUB_OUTPUT: outputPath,
    RUNNER_TEMP: run.directory,
  });

  expect({
    exitCode: result.exitCode,
    output: await readFile(outputPath, 'utf8'),
    file: await readFile(join(run.directory, 'check-results.json'), 'utf8'),
  }).toStrictEqual({
    exitCode: 0,
    output: `verdict=pass\nresults-file=${join(run.directory, 'check-results.json')}\n`,
    file: JSON.stringify(ctx.validResults),
  });
});
