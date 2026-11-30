import { expect, test } from 'bun:test';
import { buildSkillReadDirs } from './build-skill-read-dirs.ts';

test('it puts the repo .agents/skills folder before the gate skills folders', () => {
  expect(
    buildSkillReadDirs('/work/repo', ['/work/repo/.claude/skills', '/home/kit/.claude/skills']),
  ).toStrictEqual([
    '/work/repo/.agents/skills',
    '/work/repo/.claude/skills',
    '/home/kit/.claude/skills',
  ]);
});
