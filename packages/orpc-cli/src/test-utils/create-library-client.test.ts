import { expect, test } from 'bun:test';
import { createLibraryClient } from './create-library-client.ts';

test('it answers a call through the real handler', async () => {
  const client = createLibraryClient();

  const lent = await client.book.lendOut({ book: 'b-7', member: 'm-2' });

  expect(lent).toStrictEqual({ book: 'b-7', member: 'm-2', days: 14 });
});

test('it throws the declared error of a book that is on loan', async () => {
  const client = createLibraryClient();
  const lending = client.book.lendOut({ book: 'b-on-loan', member: 'm-2' });

  await expect(lending).rejects.toMatchObject({
    code: 'ON_LOAN',
    defined: true,
    message: 'The book is on loan.',
    data: { due: '2026-03-14' },
  });
});
