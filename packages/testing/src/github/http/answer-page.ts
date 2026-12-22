import { answerJSON } from './answer-json.ts';
import type { Call } from './types.ts';

const defaultPageSize = 30;

export interface Page<Item> {
  readonly items: readonly Item[];
  readonly headers: Readonly<Record<string, string>>;
}

// The page that page and per_page name, with a Link header when there is more than one.
export function pickPage<Item>(call: Call, items: readonly Item[]): Page<Item> {
  const perPage = Math.min(
    parsePositive(call.url.searchParams.get('per_page'), defaultPageSize),
    call.state.settings.maxPageSize,
  );

  const page = parsePositive(call.url.searchParams.get('page'), 1);
  const last = Math.max(1, Math.ceil(items.length / perPage));

  const links = [
    ...(page > 1 ? [['prev', Math.min(page - 1, last)] as const] : []),
    ...(page < last ? [['next', page + 1] as const, ['last', last] as const] : []),
    ...(page > 1 ? [['first', 1] as const] : []),
  ].map(([rel, number]) => {
    const url = new URL(call.url);

    url.searchParams.set('page', String(number));

    return `<${url.href}>; rel="${rel}"`;
  });

  return {
    items: items.slice((page - 1) * perPage, page * perPage),
    headers: links.length === 0 ? {} : { link: links.join(', ') },
  };
}

export function answerPage<Item>(
  call: Call,
  items: readonly Item[],
  render: (item: Item) => unknown,
): Response {
  const page = pickPage(call, items);

  return answerJSON(
    page.items.map((item) => render(item)),
    200,
    page.headers,
  );
}

function parsePositive(text: string | null, fallback: number): number {
  const value = Math.trunc(Number(text ?? ''));

  return value > 0 ? value : fallback;
}
