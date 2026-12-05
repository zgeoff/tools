import { expect, test } from 'bun:test';
import { isCIOnlyAllowed } from './is-ci-only-allowed.ts';

test.each([
  { env: { CI: 'true' }, expected: true },
  { env: { CI: '1' }, expected: true },
  { env: { CHEX_ALLOW_CI_ONLY: '1' }, expected: true },
  { env: {}, expected: false },
  { env: { CI: '' }, expected: false },
  { env: { CI: '0' }, expected: false },
  { env: { CI: 'false' }, expected: false },
  { env: { CHEX_ALLOW_CI_ONLY: '0' }, expected: false },
])('it returns $expected for $env', (row) => {
  expect(isCIOnlyAllowed(row.env)).toBe(row.expected);
});
