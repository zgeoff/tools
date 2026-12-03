import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createScriptRun } from './create-script-run.ts';

test('it runs the script from its own empty folder, with only the env it is given', async () => {
  const run = await createScriptRun(join(import.meta.dir, '../pr-gate/decide.ts'));
  const passed = await run.runScript({ VERDICT: 'pass' });
  const failed = await run.runScript({});

  expect({ passed: passed.exitCode, failed: failed.exitCode }).toStrictEqual({
    passed: 0,
    failed: 1,
  });
});
