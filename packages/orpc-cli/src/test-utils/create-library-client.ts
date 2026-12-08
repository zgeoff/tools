import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { ORPCError, implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { pick } from '@zgeoff/std';
import { libraryContract } from './library-contract.ts';

export type LibraryClient = ContractRouterClient<typeof libraryContract>;

// A real client over a real handler of the library contract, joined by a fetch that calls the
// handler, so each error is the one the client throws for a server's answer. The book's ID picks
// the answer of `book.lendOut`, and each handler answers with the optional fields it was given.
export function createLibraryClient(): LibraryClient {
  const library = implement(libraryContract);

  const router = library.router({
    book: {
      add: library.book.add.handler((options) => ({
        book: 'b-1',
        title: options.input.title,
        tags: options.input.tags ?? [],
        ...pick(options.input, ['format', 'signed', 'authors']),
      })),
      lendOut: library.book.lendOut.handler((options) => {
        const input = options.input;

        if (input.book === 'b-on-loan') {
          const refuseLoan = options.errors.ON_LOAN;

          throw refuseLoan({ data: { due: '2026-03-14' } });
        }

        if (input.book === 'b-missing') {
          throw new ORPCError('NOT_FOUND', { message: 'No book b-missing.' });
        }

        if (input.book === 'b-locked') {
          throw new ORPCError('UNAUTHORIZED', { message: 'Log in first.' });
        }

        if (input.book === 'b-broken') {
          throw new Error('The catalogue file is corrupt.');
        }

        return {
          book: input.book,
          member: input.member,
          days: input.days ?? 14,
          ...pick(input, ['note']),
        };
      }),
      remove: library.book.remove.handler(() => {}),
      watch: library.book.watch.handler(async function* watch() {
        yield await Promise.resolve({ book: 'b-1' });
      }),
    },
    member: {
      join: library.member.join.handler((options) => {
        if (options.input.name === 'taken') {
          const refuseName = options.errors.BAD_REQUEST;

          throw refuseName();
        }

        return { member: `m-${options.input.name}` };
      }),
    },
    shelf: {
      count: library.shelf.count.handler((options) => options.input.length),
      list: library.shelf.list.handler(() => ['fiction', 'maps']),
    },
  });

  const handler = new RPCHandler(router);

  return createORPCClient<LibraryClient>(
    new RPCLink({
      origin: 'http://library.test',
      url: '/rpc',
      fetch: async (url, init) => {
        const handled = await handler.handle(new Request(url, init), { prefix: '/rpc' });

        return handled.response ?? new Response('No such route.', { status: 404 });
      },
    }),
  );
}
