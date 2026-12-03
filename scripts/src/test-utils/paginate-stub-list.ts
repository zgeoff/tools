// The page of a list that the request names, as GitHub cuts it: the page size is the smaller of
// what the caller asks for and the most the stub allows.
export function paginateStubList<Item>(
  url: URL,
  pageLimit: number,
  items: readonly Item[],
): Item[] {
  const page = Number(url.searchParams.get('page') ?? '1');
  const size = Math.min(Number(url.searchParams.get('per_page') ?? '30'), pageLimit);

  return items.slice((page - 1) * size, page * size);
}
