import { expect, test } from 'bun:test';
import { collectToolsPins } from './collect-tools-pins.ts';

test('it collects each distinct commit a zgeoff/tools workflow call pins', () => {
  const first = `    uses: zgeoff/tools/.github/workflows/bun-checks.yml@${'a'.repeat(40)} # main`;
  const second = `    uses: zgeoff/tools/.github/workflows/repo-sync.yml@${'b'.repeat(40)}`;
  const own = '    uses: other/tools/.github/workflows/x.yml@main';
  const lookalike = `    uses: other-zgeoff/tools/.github/workflows/x.yml@${'c'.repeat(40)}`;

  expect(collectToolsPins([`${first}\n${second}`, first, own, lookalike])).toStrictEqual([
    'a'.repeat(40),
    'b'.repeat(40),
  ]);
});

test.each([
  ['a call that a comment holds', `# uses: zgeoff/tools/.github/workflows/x.yml@${'d'.repeat(40)}`],
  [
    'a call in the comment that trails another line',
    `    run: true # uses: zgeoff/tools/.github/workflows/x.yml@${'d'.repeat(40)}`,
  ],
])('it collects no pin from %s', (_title, text) => {
  expect(collectToolsPins([text])).toStrictEqual([]);
});
