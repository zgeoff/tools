import { expect, test } from 'bun:test';
import { createFakeState } from '../state/create-fake-state.ts';
import { collectRepoObjects } from './collect-repo-objects.ts';
import { folderMode, submoduleMode } from './constants.ts';

test('it holds the trees and blobs that a tree names, and not the commit of a submodule', () => {
  const state = createFakeState({
    apiURL: new URL('https://api.github.com'),
    now: () => 0,
    maxPageSize: 100,
    maxTreeEntries: 100_000,
  });

  state.trees.set(
    'root',
    new Map([
      ['docs', { mode: folderMode, sha: 'docs' }],
      ['vendor', { mode: submoduleMode, sha: 'elsewhere' }],
    ]),
  );

  state.trees.set('docs', new Map([['a.md', { mode: '100644', sha: 'blob' }]]));
  state.uploads.set('acme/kiln', new Set(['root']));

  expect([...collectRepoObjects(state, 'acme/kiln')]).toStrictEqual(['root', 'docs', 'blob']);
});
