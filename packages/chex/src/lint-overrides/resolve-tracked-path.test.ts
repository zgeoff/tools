import { expect, test } from 'bun:test';
import { resolveTrackedPath } from './resolve-tracked-path.ts';

function setupTest() {
  return {
    tree: {
      links: new Map([
        ['hop', 'real/deep'],
        ['file-link', 'real/rules.json'],
        ['slash-link', 'real/rules.json/'],
        ['abs-link', '/etc/rules.json'],
        ['loop-a', 'loop-b'],
        ['loop-b', 'loop-a'],
      ]),
      files: new Set(['real/rules.json', 'real/deep/keep.json', 'regular']),
      directories: new Set(['real', 'real/deep']),
    },
  };
}

test.each([
  ['a plain file', 'real/rules.json', 'real/rules.json'],
  ['a file link', 'file-link', 'real/rules.json'],
  ['a dot segment', './real/./rules.json', 'real/rules.json'],
  ['a link folder left with two dots', 'hop/../rules.json', 'real/rules.json'],
  ['a file that is no folder with two dots', 'regular/../real/rules.json', null],
  ['a trailing slash', 'real/rules.json/', null],
  ['a link with a trailing slash', 'slash-link', null],
  ['a path that leaves the repo', '../real/rules.json', null],
  ['an absolute path', '/real/rules.json', null],
  ['an absolute link target', 'abs-link', null],
  ['a loop', 'loop-a', null],
  ['a folder', 'real/deep', null],
  ['a missing file', 'real/missing.json', null],
])('it resolves %s', (_, path, expected) => {
  const ctx = setupTest();

  expect(resolveTrackedPath(path, ctx.tree)).toBe(expected);
});
