import { expect, test } from 'bun:test';
import { hashGitBlob } from './hash-git-blob.ts';

test('it gives a blob the ID that git gives it', () => {
  expect(hashGitBlob(new TextEncoder().encode('hello\n'))).toBe(
    'ce013625030ba8dba906f756967f9e9ca394464a',
  );
});
