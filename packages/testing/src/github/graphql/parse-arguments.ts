import type { Reader } from './build-reader.ts';

// The arguments in the parentheses that may start here.
export function parseArguments(
  reader: Reader,
  variables: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  if (reader.peek() !== '(') {
    return {};
  }

  reader.read();

  return parseEntries(reader, variables, ')');
}

function parseEntries(
  reader: Reader,
  variables: Readonly<Record<string, unknown>>,
  end: string,
): Record<string, unknown> {
  const entries: [string, unknown][] = [];

  while (!reader.isDone() && reader.peek() !== end) {
    const name = reader.read();

    reader.read();
    entries.push([name, parseValue(reader, variables)]);
  }

  reader.read();

  return Object.fromEntries(entries);
}

// A literal or a variable. An enum value reads as its name.
export function parseValue(reader: Reader, variables: Readonly<Record<string, unknown>>): unknown {
  const kind = reader.peekKind();
  const text = reader.read();

  if (kind === 'string') {
    return text;
  }

  if (kind === 'number') {
    return Number(text);
  }

  if (text === '$') {
    return variables[reader.read()];
  }

  if (text === '{') {
    return parseEntries(reader, variables, '}');
  }

  if (text === '[') {
    const items: unknown[] = [];

    while (!reader.isDone() && reader.peek() !== ']') {
      items.push(parseValue(reader, variables));
    }

    reader.read();

    return items;
  }

  if (text === 'null') {
    return null;
  }

  return text === 'true' || text === 'false' ? text === 'true' : text;
}
