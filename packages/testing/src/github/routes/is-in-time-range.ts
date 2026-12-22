// Whether the time is in a range of GitHub's search syntax: >=, >, <=, < or a..b, or one day. A
// bound that is a day alone stands for the whole of it.
export function isInTimeRange(time: string, range: string): boolean {
  const parts = /^(?<operator>>=|>|<=|<)?(?<value>.*)$/u.exec(range)?.groups;
  const operator = parts?.['operator'];
  const value = parts?.['value'] ?? '';
  const [from = '', to] = value.split('..');
  const at = Date.parse(time);

  if (to !== undefined) {
    return (from === '*' || at >= getStart(from)) && (to === '*' || at <= getEnd(to));
  }

  if (operator === '>=') {
    return at >= getStart(value);
  }

  if (operator === '>') {
    return at > getEnd(value);
  }

  if (operator === '<=') {
    return at <= getEnd(value);
  }

  return operator === '<' ? at < getStart(value) : at >= getStart(value) && at <= getEnd(value);
}

function getStart(bound: string): number {
  return Date.parse(bound);
}

function getEnd(bound: string): number {
  return /^\d{4}-\d{2}-\d{2}$/u.test(bound)
    ? Date.parse(bound) + 86_400_000 - 1
    : Date.parse(bound);
}
