import { expect, test } from 'bun:test';
import { resolveTargetPath } from './resolve-target-path.ts';

test('it keeps a path that crosses no symlink', () => {
  expect(resolveTargetPath('docs/guide.md', new Map())).toBe('docs/guide.md');
});

test('it writes under the real folder of a symlinked folder', () => {
  const links = new Map([['.claude/skills', '../.agents/skills']]);

  expect(resolveTargetPath('.claude/skills/tea/SKILL.md', links)).toBe(
    '.agents/skills/tea/SKILL.md',
  );
});

test('it follows a chain of symlinks', () => {
  const links = new Map([
    ['a', 'b'],
    ['b', 'c'],
  ]);

  expect(resolveTargetPath('a/file.txt', links)).toBe('c/file.txt');
});

test('it leaves a symlink at the end of the path as it is', () => {
  const links = new Map([['.claude/skills', '../.agents/skills']]);

  expect(resolveTargetPath('.claude/skills', links)).toBe('.claude/skills');
});

test('it throws for a link that leaves the repo', () => {
  const links = new Map([['a', '../../outside']]);

  expect(() => resolveTargetPath('a/file.txt', links)).toThrow('leaves the repo');
});

test('it throws for an absolute link instead of rebasing it onto the folder', () => {
  const links = new Map([['.claude/skills', '/tmp']]);

  expect(() => resolveTargetPath('.claude/skills/note.md', links)).toThrow('leaves the repo');
});

test('it throws for a loop of symlinks', () => {
  const links = new Map([
    ['a', 'b'],
    ['b', 'a'],
  ]);

  expect(() => resolveTargetPath('a/file.txt', links)).toThrow('more than 16 symlinks');
});
