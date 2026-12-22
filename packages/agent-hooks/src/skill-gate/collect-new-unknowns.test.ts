import { expect, test } from 'bun:test';
import { collectNewUnknowns } from './collect-new-unknowns.ts';

test('it keeps the first entry of each new skill and every entry that names no skill', () => {
  expect(
    collectNewUnknowns(
      [
        { rule: 'a', skill: 'testing' },
        { rule: 'b', skill: 'testing' },
        { rule: 'c', skill: 'docs-writing' },
        { rule: 'd', skill: null },
        { rule: 'e', skill: null },
      ],
      ['testing'],
      (entry) => entry.skill,
    ),
  ).toStrictEqual([
    { rule: 'a', skill: 'testing' },
    { rule: 'd', skill: null },
    { rule: 'e', skill: null },
  ]);
});
