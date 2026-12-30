import { expect, test } from 'bun:test';
import { parseFixPlan } from './parse-fix-plan.ts';
import { parseJSONLine } from './parse-json-line.ts';

test('it parses the last JSON line after a banner', () => {
  const run = { exitCode: 1, stdout: 'bun audit v1.4.3\n{"fixed":1}\n', stderr: '' };

  expect(parseJSONLine(run, 'bun audit', (value) => value)).toStrictEqual({ fixed: 1 });
});

test("it rejects a line that only starts like JSON, with bun's exit code and stderr", () => {
  const run = { exitCode: 1, stdout: '{prelude}\n', stderr: 'error: left-pad failed\n' };

  expect(() => parseJSONLine(run, 'bun audit fix --json', (value) => value)).toThrow(
    /^bun audit fix --json exited 1 and printed JSON that audit-fix can't read \(SyntaxError.*\)\.\nbun's stderr:\nerror: left-pad failed\n/u,
  );
});

test("it rejects JSON its parser refuses, with bun's exit code and stderr", () => {
  const run = { exitCode: 1, stdout: '{}\n', stderr: 'error: left-pad@^9.0.0 failed to resolve\n' };

  expect(() => parseJSONLine(run, 'bun audit fix --json', parseFixPlan)).toThrow(
    "bun audit fix --json exited 1 and printed JSON that audit-fix can't read (TypeError: bun audit fix --json has no fixes list).\nbun's stderr:\nerror: left-pad@^9.0.0 failed to resolve\n",
  );
});

test("it rejects output with no JSON line, with bun's exit code and stderr", () => {
  const run = {
    exitCode: 1,
    stdout: 'No vulnerabilities found\n',
    stderr: 'error: left-pad@^9.0.0 failed to resolve\n',
  };

  expect(() => parseJSONLine(run, 'bun audit fix --json', (value) => value)).toThrow(
    "bun audit fix --json exited 1 and printed no JSON.\nbun's stderr:\nerror: left-pad@^9.0.0 failed to resolve\n\nbun's stdout:\nNo vulnerabilities found\n",
  );
});
