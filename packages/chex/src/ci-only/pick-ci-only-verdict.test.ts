import { expect, test } from 'bun:test';
import type { CIOnlyCheck } from './pick-ci-only-verdict.ts';
import { pickCIOnlyVerdict } from './pick-ci-only-verdict.ts';

function setupTest() {
  return {
    pick: (
      check: CIOnlyCheck,
      extraArgs: readonly string[],
      env: Record<string, string | undefined> = {},
      isInPackage = false,
    ) => pickCIOnlyVerdict({ check, env, extraArgs, isInPackage, hasCommand: true }).kind,
  };
}

test.each([
  { check: 'lint', env: { CI: 'true' } },
  { check: 'typecheck', env: { CI: 'true' } },
  { check: 'lint', env: { CHEX_ALLOW_CI_ONLY: '1' } },
  { check: 'typecheck', env: { CHEX_ALLOW_CI_ONLY: '1' } },
] as const)('it allows a bare $check with $env', (row) => {
  const ctx = setupTest();

  expect(ctx.pick(row.check, [], row.env)).toBe('allow');
});

test.each([
  { check: 'lint', env: {} },
  { check: 'typecheck', env: {} },
  { check: 'lint', env: { CI: 'false' } },
  { check: 'lint', env: { CI: '' } },
  { check: 'typecheck', env: { CHEX_ALLOW_CI_ONLY: '0' } },
] as const)('it refuses a bare $check with $env', (row) => {
  const ctx = setupTest();

  expect(ctx.pick(row.check, [], row.env)).toBe('refuse');
});

test.each([{ args: ['--filter', 'pkg'] }, { args: ['--filter=pkg'] }, { args: ['-F', 'pkg'] }])(
  'it allows a typecheck with $args',
  (row) => {
    const ctx = setupTest();

    expect(ctx.pick('typecheck', row.args)).toBe('allow');
  },
);

test.each([{ args: ['--noEmit'] }, { args: ['src/a.ts'] }, { args: ['.'] }])(
  'it refuses a typecheck with $args',
  (row) => {
    const ctx = setupTest();

    expect(ctx.pick('typecheck', row.args)).toBe('refuse');
  },
);

test.each([{ args: ['src/a.ts'] }, { args: ['src'] }, { args: ['--fix', 'a.ts', 'b.ts'] }])(
  'it allows a lint with $args',
  (row) => {
    const ctx = setupTest();

    expect(ctx.pick('lint', row.args)).toBe('allow');
  },
);

test.each([{ args: [] }, { args: ['--fix'] }, { args: ['.'] }, { args: ['./'] }])(
  'it refuses a lint with $args',
  (row) => {
    const ctx = setupTest();

    expect(ctx.pick('lint', row.args)).toBe('refuse');
  },
);

test('it allows a bare typecheck run inside one package', () => {
  const ctx = setupTest();

  expect(ctx.pick('typecheck', [], {}, true)).toBe('allow');
});

test('it words a typecheck refusal with the filter to run instead', () => {
  expect(
    pickCIOnlyVerdict({
      check: 'typecheck',
      env: {},
      extraArgs: [],
      isInPackage: false,
      hasCommand: true,
    }),
  ).toStrictEqual({
    kind: 'refuse',
    message:
      'typecheck runs on the whole repo only in CI and the push hook, which checks the packages you changed. Push, or check one package with `bun run typecheck --filter <package>`. To run it here anyway, set CHEX_ALLOW_CI_ONLY=1.',
  });
});

test('it words a lint refusal with the file list to run instead', () => {
  expect(
    pickCIOnlyVerdict({
      check: 'lint',
      env: {},
      extraArgs: [],
      isInPackage: false,
      hasCommand: true,
    }),
  ).toStrictEqual({
    kind: 'refuse',
    message:
      'lint runs on the whole repo only in CI and the push hook, which checks the files you changed. Push, or lint named files with `bun run lint <file>...`. To run it here anyway, set CHEX_ALLOW_CI_ONLY=1.',
  });
});

test('it words a refusal for a gate with no command without a scoped run that needs arguments', () => {
  expect(
    pickCIOnlyVerdict({
      check: 'typecheck',
      env: {},
      extraArgs: [],
      isInPackage: false,
      hasCommand: false,
    }),
  ).toStrictEqual({
    kind: 'refuse',
    message:
      'typecheck runs on the whole repo only in CI and the push hook, which checks the packages you changed. Push, or check one package by running the script from its folder. To run it here anyway, set CHEX_ALLOW_CI_ONLY=1.',
  });
});
