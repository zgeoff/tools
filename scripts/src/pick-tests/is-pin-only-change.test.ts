import { expect, test } from 'bun:test';
import { isPinOnlyChange } from './is-pin-only-change.ts';

test.each([
  [
    'a moved pin',
    `uses: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `uses: zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    true,
  ],
  ['no change', 'name: x\n', 'name: x\n', true],
  [
    'a pin moved and a line added',
    `uses: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `uses: zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\nname: y\n`,
    false,
  ],
  [
    'another repo moved',
    `uses: other/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `uses: other/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    false,
  ],
  [
    'a pin of an owner whose name ends in zgeoff',
    `uses: other-zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `uses: other-zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    false,
  ],
  [
    'the same text inside an env value',
    `env:\n  URL: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `env:\n  URL: zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    false,
  ],
  [
    'a pin line inside a block scalar',
    `env:\n  NOTE: |\n    uses: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `env:\n  NOTE: |\n    uses: zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    false,
  ],
  [
    'a pin after a step whose run is a block scalar',
    `- run: |\n    echo hi\n  uses: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `- run: |\n    echo hi\n  uses: zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    true,
  ],
  [
    'a pin in a list item',
    `- uses: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `- uses: zgeoff/tools/.github/workflows/x.yml@${'b'.repeat(40)}\n`,
    true,
  ],
  [
    'a pin pointed at another workflow',
    `uses: zgeoff/tools/.github/workflows/x.yml@${'a'.repeat(40)}\n`,
    `uses: zgeoff/tools/.github/workflows/y.yml@${'a'.repeat(40)}\n`,
    false,
  ],
])('it answers %s', (_label, before, after, expected) => {
  expect(isPinOnlyChange(before, after)).toBe(expected);
});
