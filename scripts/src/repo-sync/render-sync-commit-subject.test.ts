import { expect, test } from 'bun:test';
import { buildMockSyncEntry } from '../test-utils/build-mock-sync-entry.ts';
import { renderSyncCommitSubject } from './render-sync-commit-subject.ts';

test('it names the entry and zgeoff/tools as its source', () => {
  expect(renderSyncCommitSubject(buildMockSyncEntry())).toBe(
    'chore: sync editorconfig from zgeoff/tools',
  );
});
