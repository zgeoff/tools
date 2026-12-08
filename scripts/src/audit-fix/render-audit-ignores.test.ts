import { expect, test } from 'bun:test';
import { renderAuditIgnores } from './render-audit-ignores.ts';

test('it keeps an emptied file as an empty object', () => {
  const current = {
    'GHSA-aaaa-bbbb-cccc': {
      package: 'left-pad',
      reason: 'no fixed version yet',
      expires: '2026-12-01',
    },
  };

  expect(renderAuditIgnores({}, current)).toBe('{}\n');
});

test('it writes no file when there are no ignores and no file', () => {
  expect(renderAuditIgnores({}, undefined)).toBeUndefined();
});

test('it leaves an empty file as it is when there are still no ignores', () => {
  expect(renderAuditIgnores({}, {})).toBeUndefined();
});

test('it leaves the file as it is when its ignores are unchanged', () => {
  const ignores = {
    'GHSA-aaaa-bbbb-cccc': {
      package: 'left-pad',
      reason: 'no fixed version yet',
      expires: '2027-01-15',
    },
  };

  expect(renderAuditIgnores(ignores, { ...ignores })).toBeUndefined();
});

test('it leaves the file as it is when its ignores differ only in order', () => {
  const first = { package: 'left-pad', reason: 'no fixed version yet', expires: '2027-01-15' };
  const second = { expires: '2027-02-01', package: 'is-odd', reason: 'waiting for a release' };

  expect(
    renderAuditIgnores(
      { 'GHSA-aaaa-aaaa-aaaa': first, 'GHSA-bbbb-bbbb-bbbb': second },
      { 'GHSA-bbbb-bbbb-bbbb': second, 'GHSA-aaaa-aaaa-aaaa': first },
    ),
  ).toBeUndefined();
});

test('it writes new ignores as indented JSON when no file exists', () => {
  const ignores = {
    'GHSA-aaaa-bbbb-cccc': {
      package: 'left-pad',
      reason: 'no fixed version yet',
      expires: '2027-01-15',
    },
  };

  expect(renderAuditIgnores(ignores, undefined)).toBe(
    '{\n  "GHSA-aaaa-bbbb-cccc": {\n    "package": "left-pad",\n    "reason": "no fixed version yet",\n    "expires": "2027-01-15"\n  }\n}\n',
  );
});
