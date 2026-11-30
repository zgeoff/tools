import { expect, test } from 'bun:test';
import { classifyCommandReads } from './classify-command-reads.ts';

test('it takes a SKILL.md under any skills folder as a loaded skill', () => {
  expect(
    classifyCommandReads(
      [
        '/repo/.agents/skills/testing/SKILL.md',
        '/repo/.claude/skills/docs-writing/SKILL.md',
        '/home/kit/.agents/skills/deslop/SKILL.md',
        '/repo/.agents/skills/testing/references/x.md',
        '/elsewhere/.agents/skills/other/SKILL.md',
      ],
      ['/repo/.agents/skills', '/repo/.claude/skills', '/home/kit/.agents/skills'],
      [],
    ),
  ).toStrictEqual({ skills: ['testing', 'docs-writing', 'deslop'], readPaths: [] });
});

test('it records the file of a reference read under any skills folder', () => {
  expect(
    classifyCommandReads(
      ['/repo/.agents/skills/ticket/references/a.md', '/home/kit/.claude/skills/tracker/c.md'],
      ['/repo/.agents/skills', '/repo/.claude/skills', '/home/kit/.claude/skills'],
      ['ticket/references/a.md', 'ticket/references/b.md', 'tracker/c.md'],
    ),
  ).toStrictEqual({
    skills: [],
    readPaths: [
      '/repo/.agents/skills/ticket/references/a.md',
      '/home/kit/.claude/skills/tracker/c.md',
    ],
  });
});
