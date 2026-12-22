import { expect, test } from 'bun:test';
import { collectATCSkills } from './collect-atc-skills.ts';

test('it collects the skills that each listing names from the atc plugin, without the prefix', () => {
  const transcript = [
    '{"type":"attachment","attachment":{"type":"skill_listing","names":["atc-skills:testing","code-style","garden-tools:pruning"]}}',
    '{"type":"system","subtype":"compact_boundary","content":"Conversation compacted"}',
    '{"type":"attachment","attachment":{"type":"skill_listing","names":["atc-skills:testing","atc-skills:docs-writing"]}}',
  ].join('\n');

  expect(collectATCSkills(transcript)).toStrictEqual(['testing', 'docs-writing']);
});

test.each([
  ['a listing with no names', '{"type":"attachment","attachment":{"type":"skill_listing"}}'],
  [
    'a message that quotes a listing',
    String.raw`{"type":"user","message":{"content":"{\"type\":\"skill_listing\",\"names\":[\"atc-skills:testing\"]}"},"note":"skill_listing"}`,
  ],
  [
    'another attachment',
    '{"type":"attachment","attachment":{"type":"invoked_skills","names":["atc-skills:testing"]},"after":"skill_listing"}',
  ],
  ['a line that is not JSON', '{"type":"attachment","attachment":{"type":"skill_listing"'],
])('it collects nothing from %s', (_, transcript) => {
  expect(collectATCSkills(transcript)).toStrictEqual([]);
});
