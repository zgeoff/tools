import { expect, test } from 'bun:test';
import { isCheckedPackage } from './is-checked-package.ts';

test.each([
  ['a package with no build', {}, true],
  ['a private package', { private: true }, false],
  [
    'a build that keeps imports external',
    { scripts: { build: 'bun build src/index.ts --outdir dist --packages external' } },
    true,
  ],
  [
    'a build with the equals form',
    { scripts: { build: 'bun build src/index.ts --packages=external' } },
    true,
  ],
  [
    'a build that bundles its imports',
    { scripts: { build: 'bun build src/index.ts --outdir dist' } },
    false,
  ],
  [
    'a build that bundles inside a quoted shell command',
    { scripts: { build: "sh -c 'bun build src/index.ts'" } },
    false,
  ],
  [
    'a build with a partial external list',
    { scripts: { build: 'bun build src/index.ts --external=zod' } },
    true,
  ],
  [
    'a bun build in a script that is no build',
    {
      scripts: {
        build: 'tsc',
        demo: 'bun build demo.ts',
      },
    },
    true,
  ],
])('it reports %s as checked: %p', (_title, manifest, checked) => {
  expect(isCheckedPackage({ name: '@acme/ledger', ...manifest })).toStrictEqual(checked);
});
