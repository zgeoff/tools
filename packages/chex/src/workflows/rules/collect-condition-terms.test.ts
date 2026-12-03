import { expect, test } from 'bun:test';
import { collectConditionTerms } from './collect-condition-terms.ts';

function setupTest() {
  return { collectConditionTerms };
}

test.each([
  [undefined, []],
  [true, ['true']],
  ['always()', ['always()']],
  [`\${{ always() }}`, ['always()']],
  [
    `\${{ !cancelled() && github.event_name == 'push' }}`,
    ['!cancelled()', "github.event_name=='push'"],
  ],
  ['(a && (b && c)) && d', ['a', 'b', 'c', 'd']],
  ["!contains(needs.*.result, 'a && b')", ["!contains(needs.*.result,'a && b')"]],
  ["needs.a.result == 'fail ure'", ["needs.a.result=='fail ure'"]],
  ["needs.a.result == 'Success'", ["needs.a.result=='success'"]],
  ['f(a || b) && c', ['f(a||b)', 'c']],
  ['a || b', undefined],
  ['a && b || c', undefined],
  ['(a || b) && c', undefined],
  [`a && \${{ b }}`, undefined],
  [5, undefined],
])('#collectConditionTerms reads %p as %p', (condition, expected) => {
  const ctx = setupTest();

  expect(ctx.collectConditionTerms(condition)).toStrictEqual(expected);
});
