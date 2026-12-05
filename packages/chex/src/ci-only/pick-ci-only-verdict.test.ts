import { expect, test } from 'bun:test';
import { pickCIOnlyVerdict } from './pick-ci-only-verdict.ts';

test.each([
  { isInPackage: true, isScoped: false },
  { isInPackage: false, isScoped: true },
])('it allows a run with $isInPackage and $isScoped', (row) => {
  expect(pickCIOnlyVerdict({ check: 'lint', ...row })).toStrictEqual({ kind: 'allow' });
});

test('it words a typecheck refusal with the filter to run instead', () => {
  expect(
    pickCIOnlyVerdict({ check: 'typecheck', isInPackage: false, isScoped: false }),
  ).toStrictEqual({
    kind: 'refuse',
    message:
      'typecheck runs on the whole repo only in CI and the push hook, which checks the packages you changed. Push, or check one package with `bun run typecheck --filter <package>`. To run it here anyway, set CHEX_ALLOW_CI_ONLY=1.',
  });
});

test('it words a lint refusal with the file list to run instead', () => {
  expect(pickCIOnlyVerdict({ check: 'lint', isInPackage: false, isScoped: false })).toStrictEqual({
    kind: 'refuse',
    message:
      'lint runs on the whole repo only in CI and the push hook, which checks the files you changed. Push, or lint named files with `bun run lint <file>...`. To run it here anyway, set CHEX_ALLOW_CI_ONLY=1.',
  });
});
