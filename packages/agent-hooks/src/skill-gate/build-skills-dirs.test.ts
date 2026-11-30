import { expect, test } from 'bun:test';
import { buildSkillsDirs } from './build-skills-dirs.ts';

test('it lists the repo skills folder, then both user skills folders', () => {
  expect(buildSkillsDirs('/work/repo', '/home/kit')).toStrictEqual([
    '/work/repo/.claude/skills',
    '/home/kit/.claude/skills',
    '/home/kit/.agents/skills',
  ]);
});

test('it lists only the repo skills folder when there is no home folder', () => {
  expect(buildSkillsDirs('/work/repo', null)).toStrictEqual(['/work/repo/.claude/skills']);
});
