import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { parseCheckResults } from './parse-check-results.ts';
import type { DocsResult } from './types.ts';
import { buildCheckResults, writeCheckResults } from './write-check-results.ts';

function setupTest() {
  const steps = {
    tools: { outcome: 'success', conclusion: 'success', outputs: {} },
    docs: { outcome: 'success', conclusion: 'success', outputs: {} },
    commits: { outcome: 'failure', conclusion: 'failure', outputs: {} },
    gitleaks: { outcome: 'skipped', conclusion: 'skipped', outputs: {} },
  };

  const leak = {
    RuleID: 'generic-api-key',
    File: 'src/a.ts',
    StartLine: 7,
    Commit: 'abc123def',
    Secret: 'REDACTED',
    Match: 'token = REDACTED',
    Author: 'someone',
  };

  const outputs: string[] = [];
  const read: string[] = [];

  const runWriter = (report: string | null) =>
    writeCheckResults({
      env: { GITHUB_OUTPUT: '/o', RUNNER_TEMP: '/tmp/run', STEPS: JSON.stringify(steps) },
      readText: (path) => {
        read.push(path);

        return Promise.resolve(report);
      },
      appendOutput: (_path, text) => {
        outputs.push(text);

        return Promise.resolve();
      },
      writeOutput: () => {},
    });

  return { steps, leak, outputs, read, runWriter };
}

test('it lists each step outcome and maps the docs outcome', () => {
  const ctx = setupTest();

  expect(buildCheckResults(ctx.steps, [])).toStrictEqual({
    version: 1,
    checks: [
      { id: 'tools', outcome: 'success' },
      { id: 'docs', outcome: 'success' },
      { id: 'commits', outcome: 'failure' },
      { id: 'gitleaks', outcome: 'skipped' },
    ],
    docs: 'passed',
    gitleaksCount: 0,
    gitleaks: [],
  });
});

test.each<[string, DocsResult]>([
  ['failure', 'failed'],
  ['skipped', 'not-run'],
  ['cancelled', 'not-run'],
])('it reports docs %s as %s', (outcome, docs) => {
  expect(buildCheckResults({ docs: { outcome } }, []).docs).toBe(docs);
});

test('it reports docs as not run when the step is missing', () => {
  expect(buildCheckResults({}, []).docs).toBe('not-run');
});

test('it keeps only the file, line, rule and commit of a finding', () => {
  const ctx = setupTest();

  expect(buildCheckResults(ctx.steps, [ctx.leak]).gitleaks).toStrictEqual([
    { file: 'src/a.ts', startLine: 7, ruleId: 'generic-api-key', commit: 'abc123def' },
  ]);
});

test('it replaces a control character of a file path', () => {
  const ctx = setupTest();

  expect(buildCheckResults(ctx.steps, [{ ...ctx.leak, File: 'a\nb.ts' }]).gitleaks).toMatchObject([
    { file: 'a?b.ts' },
  ]);
});

test.each([
  ['a dollar sign', 'a$b.ts', 'a?b.ts'],
  ['a command substitution', '$(id).ts', '?(id).ts'],
  ['a backtick', 'a`id`.ts', 'a?id?.ts'],
  ['a lone surrogate', 'a\uD800b.ts', 'a\uFFFDb.ts'],
])('it keeps a finding whose file name holds %s, with the name made safe', (_name, file, safe) => {
  const ctx = setupTest();

  expect(buildCheckResults(ctx.steps, [{ ...ctx.leak, File: file }]).gitleaks).toMatchObject([
    { file: safe },
  ]);
});

test('it cuts a long file name without splitting a surrogate pair', () => {
  const ctx = setupTest();
  const file = `${'a'.repeat(1023)}\u{1F600}`;
  const [finding] = buildCheckResults(ctx.steps, [{ ...ctx.leak, File: file }]).gitleaks;

  expect({ file: finding?.file, isWellFormed: finding?.file.isWellFormed() }).toStrictEqual({
    file: 'a'.repeat(1023),
    isWellFormed: true,
  });
});

test('it keeps the first 50 findings and the count of all of them when the results pass the limit', () => {
  const ctx = setupTest();

  const report = Array.from({ length: 5001 }, (_, index) => ({
    ...ctx.leak,
    File: `src/${index}.ts`,
  }));

  const results = buildCheckResults(ctx.steps, report);

  expect({
    kept: results.gitleaks.length,
    count: results.gitleaksCount,
    checks: results.checks.length,
    isAccepted: parseCheckResults(results) !== undefined,
  }).toStrictEqual({ kept: 50, count: 5001, checks: 4, isAccepted: true });
});

test('it keeps no findings, and the count, when 50 of them pass the limit', () => {
  const ctx = setupTest();

  const report = Array.from({ length: 100 }, (_, index) => ({
    ...ctx.leak,
    File: `${'d/'.repeat(500)}${index}.ts`,
  }));

  const results = buildCheckResults(ctx.steps, report);

  expect({ kept: results.gitleaks.length, count: results.gitleaksCount }).toStrictEqual({
    kept: 0,
    count: 100,
  });
});

test('it keeps every finding of a payload under the limit, whatever its count', () => {
  const ctx = setupTest();
  const results = buildCheckResults(ctx.steps, [ctx.leak, ctx.leak]);

  expect({ kept: results.gitleaks.length, count: results.gitleaksCount }).toStrictEqual({
    kept: 2,
    count: 2,
  });
});

test('it writes a results output that fits an environment variable', async () => {
  const ctx = setupTest();

  const report = Array.from({ length: 6000 }, (_, index) => ({
    ...ctx.leak,
    File: `src/${index}.ts`,
  }));

  await ctx.runWriter(JSON.stringify(report));

  const environmentValueBytes = Buffer.byteLength(JSON.stringify(ctx.outputs.join('')));

  expect(environmentValueBytes).toBeLessThan(100_000);
});

test('it writes the results as one output line, with the gitleaks report read from RUNNER_TEMP', async () => {
  const ctx = setupTest();

  const exitCode = await ctx.runWriter(JSON.stringify([ctx.leak]));

  const [line = ''] = ctx.outputs;

  expect({
    exitCode,
    read: ctx.read,
    prefix: line.slice(0, 9),
    lines: line.split('\n').length,
  }).toStrictEqual({
    exitCode: 0,
    read: ['/tmp/run/gitleaks.json'],
    prefix: 'results={',
    lines: 2,
  });
});

test('it writes no findings when no report exists', async () => {
  const ctx = setupTest();

  await ctx.runWriter(null);

  expect(ctx.outputs.join('')).toContain('"gitleaksCount":0,"gitleaks":[]');
});

test('it writes the results output when run as a script', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'write-check-results.ts'));

  const outputPath = join(run.directory, 'output');

  const result = await run.runScript({
    STEPS: JSON.stringify({ docs: { outcome: 'success' } }),
    GITHUB_OUTPUT: outputPath,
    RUNNER_TEMP: run.directory,
  });

  expect({ exitCode: result.exitCode, output: await readFile(outputPath, 'utf8') }).toStrictEqual({
    exitCode: 0,
    output:
      'results={"version":1,"checks":[{"id":"docs","outcome":"success"}],"docs":"passed","gitleaksCount":0,"gitleaks":[]}\n',
  });
});
