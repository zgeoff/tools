import { expect, test } from 'bun:test';
import { buildSkillsDirs } from './build-skills-dirs.ts';

test.each([
  ['claude-code', '/home/kit/.claude/skills'],
  ['codex', '/home/kit/.agents/skills'],
] as const)(
  'it lists the repo skills folder, then the %s user skills folder',
  (harness, userDir) => {
    expect(buildSkillsDirs('/work/repo', '/home/kit', harness)).toStrictEqual([
      '/work/repo/.claude/skills',
      userDir,
    ]);
  },
);

test('it lists only the repo skills folder when there is no home folder', () => {
  expect(buildSkillsDirs('/work/repo', null, 'codex')).toStrictEqual(['/work/repo/.claude/skills']);
});
