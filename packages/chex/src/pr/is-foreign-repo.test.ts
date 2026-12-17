import { expect, test } from 'bun:test';
import { isForeignRepo } from './is-foreign-repo.ts';

test.each([
  { repo: 'owner/name', origin: 'owner/name', foreign: false },
  { repo: 'Owner/Name', origin: 'owner/name', foreign: false },
  { repo: 'github.com/owner/name', origin: 'owner/name', foreign: false },
  { repo: 'https://github.com/owner/name.git', origin: 'owner/name', foreign: false },
  { repo: 'owner/other', origin: 'owner/name', foreign: true },
  { repo: 'other/name', origin: 'owner/name', foreign: true },
  { repo: 'owner/name', origin: undefined, foreign: true },
])('it reads --repo $repo against the origin $origin as foreign: $foreign', (row) => {
  expect(isForeignRepo(row.repo, row.origin)).toBe(row.foreign);
});
