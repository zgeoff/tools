import type { FakeState } from '../state/types.ts';
import type { PageArgs, PageInfoPayload } from './types.ts';

export interface PageSlice<Item> {
  readonly items: readonly Item[];
  readonly pageInfo: PageInfoPayload;
}

// The page of a connection: up to first items after the cursor.
export function pickPageSlice<Item>(
  state: FakeState,
  items: readonly Item[],
  args: PageArgs,
): PageSlice<Item> {
  const start = parseCursor(args.after);
  const end = start + Math.min(args.first ?? 100, state.settings.maxPageSize);
  const page = items.slice(start, end);

  return {
    items: page,
    pageInfo: {
      hasNextPage: end < items.length,
      endCursor: page.length === 0 ? null : toCursor(start + page.length),
    },
  };
}

function parseCursor(cursor: string | null | undefined): number {
  return (
    Number(
      Buffer.from(cursor ?? '', 'base64url')
        .toString()
        .replace('cursor:', ''),
    ) || 0
  );
}

function toCursor(index: number): string {
  return Buffer.from(`cursor:${index}`).toString('base64url');
}
