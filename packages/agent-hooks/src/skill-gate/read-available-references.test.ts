import { expect, test } from 'bun:test';
import { readAvailableReferences } from './read-available-references.ts';

test('it maps each reference a skills folder holds to its path, once, in gate order', async () => {
  const files = new Set([
    '/repo/.claude/skills/ticket-review/references/reasons.md',
    '/repo/.claude/skills/tracker/references/fields.md',
  ]);

  const references = await readAvailableReferences(
    (filePath) => Promise.resolve(files.has(filePath)),
    '/repo',
    ['/repo/.claude/skills'],
    [
      {
        tool: 'mcp__tracker__update_ticket',
        skills: [],
        references: ['ticket-review/references/reasons.md', 'ticket-review/references/gone.md'],
      },
      {
        tool: 'mcp__tracker__close_ticket',
        skills: [],
        references: ['tracker/references/fields.md', 'ticket-review/references/reasons.md'],
      },
    ],
  );

  expect([...references]).toStrictEqual([
    ['ticket-review/references/reasons.md', '.claude/skills/ticket-review/references/reasons.md'],
    ['tracker/references/fields.md', '.claude/skills/tracker/references/fields.md'],
  ]);
});

test('it maps a reference that only a folder outside the repo holds to its absolute path', async () => {
  const files = new Set(['/home/kit/.claude/skills/tracker/references/fields.md']);

  const references = await readAvailableReferences(
    (filePath) => Promise.resolve(files.has(filePath)),
    '/repo',
    ['/repo/.claude/skills', '/home/kit/.claude/skills'],
    [
      {
        tool: 'mcp__tracker__close_ticket',
        skills: [],
        references: ['tracker/references/fields.md'],
      },
    ],
  );

  expect([...references]).toStrictEqual([
    ['tracker/references/fields.md', '/home/kit/.claude/skills/tracker/references/fields.md'],
  ]);
});
