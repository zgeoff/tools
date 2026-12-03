import { expect, test } from 'bun:test';
import { buildTreeAfterChanges } from './build-tree-after-changes.ts';

test('it writes and removes files through each commit in order', () => {
  const content = new TextEncoder().encode('hello\n');

  const files = new Map([
    ['old.txt', { sha: 'a', mode: '100644' }],
    ['keep.txt', { sha: 'b', mode: '100644' }],
  ]);

  const applied = buildTreeAfterChanges(files, [
    {
      name: 'tea',
      description: 'Tea',
      subject: 'chore: sync tea',
      files: [{ kind: 'write', path: 'tea.txt', mode: '100755', content }],
    },
    {
      name: 'retired-files',
      description: 'Old',
      subject: 'chore: remove',
      files: [{ kind: 'remove', path: 'old.txt' }],
    },
  ]);

  expect(applied).toStrictEqual(
    new Map([
      ['keep.txt', { sha: 'b', mode: '100644' }],
      ['tea.txt', { sha: 'ce013625030ba8dba906f756967f9e9ca394464a', mode: '100755' }],
    ]),
  );
});
