import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { decide } from './decide.ts';

test.each([
  ['pass', 0],
  ['fail', 1],
  ['', 1],
  [undefined, 1],
])('it exits as the verdict %p says', (verdict, expected) => {
  const output: string[] = [];

  const exitCode = decide({
    verdict,
    writeOutput: (text) => {
      output.push(text);
    },
  });

  expect({ exitCode, printed: output.join('') !== '' }).toStrictEqual({
    exitCode: expected,
    printed: true,
  });
});

test('it exits 1 with an error when run as a script with a failing verdict', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'decide.ts'));
  const result = await run.runScript({ VERDICT: 'fail' });

  expect({
    exitCode: result.exitCode,
    isError: result.stdout.startsWith('::error::'),
  }).toStrictEqual({
    exitCode: 1,
    isError: true,
  });
});

test('it exits 0 when run as a script with a passing verdict', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'decide.ts'));
  const result = await run.runScript({ VERDICT: 'pass' });

  expect(result.exitCode).toBe(0);
});

test('it names the variable size limit when the read step wrote no verdict', () => {
  const output: string[] = [];

  decide({
    verdict: undefined,
    writeOutput: (text) => {
      output.push(text);
    },
  });

  expect(output.join('')).toContain('over the 128 KB a variable can hold');
});
