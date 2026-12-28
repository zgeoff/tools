import { expect, test } from 'bun:test';
import { buildCIPlanOutput } from './build-ci-plan-output.ts';

test('it prints the plan as one line of JSON and exits 0', () => {
  const output = buildCIPlanOutput(
    'scripts: [lint, boundaries]\nnode-version: 24\nslow-tests:\n  images: always\n',
    '{"scripts":{"lint":"x","test":"y","boundaries":"z"}}',
  );

  expect(output).toStrictEqual({
    exitCode: 0,
    lines: [
      '{"scripts":["lint","boundaries"],"nodeVersion":"24","timeoutMinutes":20,"slowTests":{"images":"always"},"imagePins":{}}',
    ],
  });
});

test('it prints an empty plan for a repo with no file and no package.json', () => {
  const output = buildCIPlanOutput(undefined, undefined);

  expect(output).toStrictEqual({
    exitCode: 0,
    lines: ['{"scripts":[],"nodeVersion":null,"timeoutMinutes":20,"slowTests":{},"imagePins":{}}'],
  });
});

test('it prints an empty plan for listed scripts when there is no package.json', () => {
  const output = buildCIPlanOutput('scripts: [lint]\n', undefined);

  expect(output).toStrictEqual({
    exitCode: 0,
    lines: ['{"scripts":[],"nodeVersion":null,"timeoutMinutes":20,"slowTests":{},"imagePins":{}}'],
  });
});

test('it prints a slow test named __proto__', () => {
  const output = buildCIPlanOutput('slow-tests:\n  __proto__: always\n', undefined);

  expect(output).toStrictEqual({
    exitCode: 0,
    lines: [
      '{"scripts":[],"nodeVersion":null,"timeoutMinutes":20,"slowTests":{"__proto__":"always"},"imagePins":{}}',
    ],
  });
});

test('it prints each error as an error annotation and exits 1', () => {
  const output = buildCIPlanOutput(
    'retries: 3\nscripts: [build, lint]\n',
    '{"scripts":{"lint":"x"}}',
  );

  expect(output).toStrictEqual({
    exitCode: 1,
    lines: [
      '::error::.github/ci.yml has the unknown key "retries"; remove it, or use one of scripts, node-version, timeout-minutes, slow-tests, image-pins.',
      '::error::.github/ci.yml lists "build", but package.json defines no script of that name; add the script or remove it from scripts.',
    ],
  });
});

test('it escapes a newline in an error so it stays on one line', () => {
  const output = buildCIPlanOutput('"a\\n::error::forged": 1\n', undefined);

  expect(output).toStrictEqual({
    exitCode: 1,
    lines: [
      '::error::.github/ci.yml has the unknown key "a%0A::error::forged"; remove it, or use one of scripts, node-version, timeout-minutes, slow-tests, image-pins.',
    ],
  });
});

test('it reports a malformed package.json as an error annotation', () => {
  const output = buildCIPlanOutput(undefined, '{"scripts":');

  expect(output).toStrictEqual({
    exitCode: 1,
    lines: ['::error::package.json is not valid JSON; fix the syntax.'],
  });
});

test('it plans the standard list from a package.json with no scripts key', () => {
  const output = buildCIPlanOutput(undefined, '{"name":"x"}');

  expect(output).toStrictEqual({
    exitCode: 0,
    lines: ['{"scripts":[],"nodeVersion":null,"timeoutMinutes":20,"slowTests":{},"imagePins":{}}'],
  });
});
