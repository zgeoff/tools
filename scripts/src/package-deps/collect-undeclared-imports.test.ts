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
  const faults = collectUndeclaredImports({ name: '@acme/ledger' }, [
    { path: 'src/run.ts', text: "import { sum } from '@acme/other/sum';" },
  ]);

  expect(faults).toStrictEqual([
    '@acme/ledger: src/run.ts imports @acme/other, which is missing; move it to dependencies',
  ]);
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

test('it accepts a relative import, a node built-in and the package itself', () => {
  const faults = collectUndeclaredImports({ name: '@acme/ledger' }, [
    {
      path: 'src/run.ts',
      text: "import { a } from './a.ts';\nimport fs from 'node:fs';\nimport { b } from '@acme/ledger/b';",
    },
  ]);

  expect(faults).toStrictEqual([]);
});

test('it skips a package whose build bundles its imports', () => {
  const faults = collectUndeclaredImports(
    {
      name: '@acme/ledger',
      scripts: { build: 'bun build src/index.ts --outdir dist' },
      devDependencies: { zod: '1.0.0' },
    },
    [{ path: 'src/run.ts', text: "import { z } from 'zod';" }],
  );

  expect(faults).toStrictEqual([]);
});

test('it checks a package whose build keeps its imports external', () => {
  const faults = collectUndeclaredImports(
    {
      name: '@acme/ledger',
      scripts: { build: 'bun build src/index.ts --outdir dist --packages external' },
      devDependencies: { zod: '1.0.0' },
    },
    [{ path: 'src/run.ts', text: "import { z } from 'zod';" }],
  );

  expect(faults).toHaveLength(1);
});

test('it skips a private package', () => {
  const faults = collectUndeclaredImports({ name: '@acme/ledger', private: true }, [
    { path: 'src/run.ts', text: "import { z } from 'zod';" },
  ]);

  expect(faults).toStrictEqual([]);
});
