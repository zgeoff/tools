import type { Reader } from './build-reader.ts';
import { parseArguments } from './parse-arguments.ts';

export type Selection =
  | {
      readonly kind: 'field';
      readonly name: string;
      readonly key: string;
      readonly args: Readonly<Record<string, unknown>>;
      readonly selections: readonly Selection[];
    }
  | { readonly kind: 'spread'; readonly name: string }
  | { readonly kind: 'inline'; readonly selections: readonly Selection[] };

// The selection set that starts at the next brace.
export function parseSelections(
  reader: Reader,
  variables: Readonly<Record<string, unknown>>,
): readonly Selection[] {
  const selections: Selection[] = [];

  reader.read();

  while (!reader.isDone() && reader.peek() !== '}') {
    selections.push(parseSelection(reader, variables));
  }

  reader.read();

  return selections;
}

function parseSelection(reader: Reader, variables: Readonly<Record<string, unknown>>): Selection {
  const first = reader.read();

  if (first === '...') {
    if (reader.peek() !== 'on' && reader.peekKind() === 'name') {
      const name = reader.read();

      parseDirectives(reader, variables);

      return { kind: 'spread', name };
    }

    reader.skipTo('{');

    return { kind: 'inline', selections: parseSelections(reader, variables) };
  }

  const isAliased = reader.peek() === ':';

  if (isAliased) {
    reader.read();
  }

  const name = isAliased ? reader.read() : first;
  const args = parseArguments(reader, variables);

  parseDirectives(reader, variables);

  const selections = reader.peek() === '{' ? parseSelections(reader, variables) : [];

  return { kind: 'field', name, key: first, args, selections };
}

// The fake selects every field a resolver answers, so a directive changes nothing.
function parseDirectives(reader: Reader, variables: Readonly<Record<string, unknown>>): void {
  while (reader.peek() === '@') {
    reader.read();
    reader.read();

    parseArguments(reader, variables);
  }
}
