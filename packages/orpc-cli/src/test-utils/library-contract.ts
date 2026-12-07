import { eventIterator, oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { openapi } from '@orpc/openapi';
import { z } from 'zod';

const author = z.object({ name: z.string() });

const newBook = z.object({
  title: z.string().describe('The title on the cover.'),
  format: z.enum(['hardback', 'paperback']).optional(),
  signed: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  authors: z.array(author).optional(),
});

const addedBook = z.object({
  book: z.string(),
  title: z.string(),
  tags: z.array(z.string()),
  format: z.enum(['hardback', 'paperback']).optional(),
  signed: z.boolean().optional(),
  authors: z.array(author).optional(),
});

const loanTerms = z.object({ days: z.number().int().optional(), note: z.string().optional() });

const loan = z.object({
  book: z.string(),
  member: z.string(),
  days: z.number().int(),
  note: z.string().optional(),
});

const onLoan = { message: 'The book is on loan.', data: z.object({ due: z.string() }) };
const arrival = z.object({ book: z.string() });

// An invented library's contract, with one procedure for each shape the CLI maps.
export const libraryContract = {
  book: {
    add: oc
      .meta(mcp.tool({ description: 'Adds a book to the catalogue.' }))
      .input(newBook)
      .output(addedBook),
    lendOut: oc
      .meta(openapi({ description: 'Lends a book to a member.', summary: 'Lend a book' }))
      .errors({ ON_LOAN: onLoan })
      .input(z.object({ book: z.string(), member: z.string() }))
      .input(loanTerms)
      .output(loan),
    remove: oc.meta(openapi({ summary: 'Removes a book.' })).input(z.object({ book: z.string() })),
    watch: oc.output(eventIterator(arrival)),
  },
  member: {
    join: oc
      .errors({ BAD_REQUEST: { message: 'The name is taken.' } })
      .input(z.object({ name: z.string() }))
      .output(z.object({ member: z.string() })),
  },
  shelf: {
    count: oc.input(z.string()).output(z.number().int()),
    list: oc.output(z.array(z.string())),
  },
};
