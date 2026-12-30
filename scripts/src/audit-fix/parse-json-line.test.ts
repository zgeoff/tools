import { expect, test } from 'bun:test';
import { parseJSONLine } from './parse-json-line.ts';

test('it parses the last JSON line after a banner', () => {
  expect(
    parseJSONLine(
      { exitCode: 1, stdout: 'bun audit v1.4.3\n{"fixed":1}\n', stderr: '' },
      'bun audit',
    ),
  ).toStrictEqual({ fixed: 1 });
});

test("it rejects a line that only starts like JSON, with bun's stderr in the error", () => {
  const run = { exitCode: 1, stdout: '{prelude}\n', stderr: 'error: left-pad failed\n' };

  expect(() => parseJSONLine(run, 'bun audit fix --json')).toThrow(
    "bun audit fix --json exited 1 and printed a line that is not JSON.\nbun's stderr:\nerror: left-pad failed\n",
  );
});

test("it rejects output with no JSON line, with bun's stderr in the error", () => {
  const run = {
    exitCode: 1,
    stdout: 'No vulnerabilities found\n',
    stderr: 'error: left-pad@^9.0.0 failed to resolve\n',
  };

  expect(() => parseJSONLine(run, 'bun audit fix --json')).toThrow(
    "bun audit fix --json exited 1 and printed no JSON.\nbun's stderr:\nerror: left-pad@^9.0.0 failed to resolve\n\nbun's stdout:\nNo vulnerabilities found\n",
  );
});
