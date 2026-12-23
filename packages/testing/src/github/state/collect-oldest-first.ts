// The items by their time, oldest first, whatever order they came in. Items of one time keep it. The
// fake stores each timestamp in one fixed form, so the strings sort by time.
export function collectOldestFirst<Item>(
  items: Iterable<Item>,
  getTime: (item: Item) => string,
): Item[] {
  return [...items].toSorted((left, right) => getTime(left).localeCompare(getTime(right)));
}
