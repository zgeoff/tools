import { expect, test } from 'bun:test';
import makeGlobMatcher from './make-glob-matcher.js';

test.each([
  ['a ** across folders', 'services/**/013-*.ts', 'services/api/src/migrations/013-add-brews.ts'],
  ['a ** across no folder', 'services/**/013-*.ts', 'services/013-add-brews.ts'],
  [
    'a ** across a folder with a line break in its name',
    'services/**/013-*.ts',
    'services/tea\nroom/migrations/013-add-brews.ts',
  ],
  [
    'a trailing ** across a folder with a line break in its name',
    'services/**',
    'services/tea\nroom/migrations/013-add-brews.ts',
  ],
  ['a * within a name with a line break', 'services/*/brew.ts', 'services/tea\nroom/brew.ts'],
])('it matches %s', (_, glob, path) => {
  const isMatch = makeGlobMatcher([glob]);

  expect(isMatch(path)).toBe(true);
});

test.each([
  ['a * that would cross a folder', 'services/*/013-*.ts', 'services/api/src/013-add-brews.ts'],
  ['a ** before another file name', 'services/**/013-*.ts', 'services/api/src/014-add-cups.ts'],
])('it refuses %s', (_, glob, path) => {
  const isMatch = makeGlobMatcher([glob]);

  expect(isMatch(path)).toBe(false);
});
