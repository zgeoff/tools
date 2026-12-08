import { expect, test } from 'bun:test';
import { collectUndeclaredImports } from './collect-undeclared-imports.ts';

test('it flags an import that the manifest lists only in devDependencies', () => {
  const faults = collectUndeclaredImports(
    { name: '@acme/ledger', devDependencies: { 'tiny-widget': '1.0.0' } },
    [{ path: 'src/run.ts', text: "import widget from 'tiny-widget';" }],
  );

  expect(faults).toStrictEqual([
    '@acme/ledger: src/run.ts imports tiny-widget, which is only in devDependencies; move it to dependencies',
  ]);
});

test('it flags an import that the manifest does not list', () => {
  const faults = collectUndeclaredImports({ name: '@acme/ledger', devDependencies: {} }, [
    {
      path: 'src/run.ts',
      text: "import { sum } from '@acme/other/sum';\nimport c from 'constructor';",
    },
  ]);

  expect(faults).toStrictEqual([
    '@acme/ledger: src/run.ts imports @acme/other, which is missing; move it to dependencies',
    '@acme/ledger: src/run.ts imports constructor, which is missing; move it to dependencies',
  ]);
});

test('it flags a file that does not parse', () => {
  const faults = collectUndeclaredImports({ name: '@acme/ledger' }, [
    { path: 'src/run.ts', text: 'import {' },
  ]);

  expect(faults).toStrictEqual(['@acme/ledger: src/run.ts does not parse']);
});

test.each([
  ['dependencies', { dependencies: { zod: '1.0.0' } }],
  ['peerDependencies', { peerDependencies: { zod: '1.0.0' } }],
  ['optionalDependencies', { optionalDependencies: { zod: '1.0.0' } }],
])('it accepts an import listed in %s', (_field, fields) => {
  const faults = collectUndeclaredImports({ name: '@acme/ledger', ...fields }, [
    { path: 'src/run.ts', text: "import { z } from 'zod';" },
  ]);

  expect(faults).toStrictEqual([]);
});

test('it accepts a relative import, a node built-in, an alias and the package itself', () => {
  const faults = collectUndeclaredImports({ name: '@acme/ledger' }, [
    {
      path: 'src/run.ts',
      text: [
        "import { a } from './a.ts';",
        "import fs from 'node:fs';",
        "import { readFile } from 'fs/promises';",
        "import { c } from '#internal/c';",
        "import { b } from '@acme/ledger/b';",
      ].join('\n'),
    },
  ]);

  expect(faults).toStrictEqual([]);
});
