import { expect, test } from 'bun:test';
import { renderAuditIgnores } from './render-audit-ignores.ts';

test('it keeps an emptied file as an empty object', () => {
  expect(renderAuditIgnores({}, true)).toBe('{}\n');
});

test('it writes no file when there are no ignores and no file', () => {
  expect(renderAuditIgnores({}, false)).toBeUndefined();
});

test.each([true, false])(
  'it writes the ignores as indented JSON when the file exists is %p',
  (fileExists) => {
    const ignores = {
      'GHSA-aaaa-bbbb-cccc': {
        package: 'left-pad',
        reason: 'no fixed version yet',
        expires: '2027-01-15',
      },
    };

    expect(renderAuditIgnores(ignores, fileExists)).toBe(
      '{\n  "GHSA-aaaa-bbbb-cccc": {\n    "package": "left-pad",\n    "reason": "no fixed version yet",\n    "expires": "2027-01-15"\n  }\n}\n',
    );
  },
);
