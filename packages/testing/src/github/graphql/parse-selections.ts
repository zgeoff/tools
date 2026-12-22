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

// The selection set that starts at the next brace, without what @skip and @include leave out.
export function parseSelections(
  reader: Reader,
  variables: Readonly<Record<string, unknown>>,
): readonly Selection[] {
  const selections: Selection[] = [];

  reader.read();

  while (!reader.isDone() && reader.peek() !== '}') {
    const selection = parseSelection(reader, variables);

    if (selection !== null) {
      selections.push(selection);
    }
  }

  reader.read();

  return selections;
}

// null for a selection that a directive leaves out.
function parseSelection(
  reader: Reader,
  variables: Readonly<Record<string, unknown>>,
): Selection | null {
  const first = reader.read();

  if (first === '...') {
    return parseSpread(reader, variables);
  }

  const isAliased = reader.peek() === ':';

  if (isAliased) {
    reader.read();
  }

  const name = isAliased ? reader.read() : first;
  const args = parseArguments(reader, variables);
  const isSelected = isIncluded(reader, variables);
  const selections = reader.peek() === '{' ? parseSelections(reader, variables) : [];

  return isSelected ? { kind: 'field', name, key: first, args, selections } : null;
}

// A named fragment spread, or a fragment written in place.
function parseSpread(
  reader: Reader,
  variables: Readonly<Record<string, unknown>>,
): Selection | null {
  if (reader.peek() !== 'on' && reader.peekKind() === 'name') {
    const name = reader.read();

    return isIncluded(reader, variables) ? { kind: 'spread', name } : null;
  }

  if (reader.peek() === 'on') {
    reader.read();
    reader.read();
  }

  const isSelected = isIncluded(reader, variables);
  const selections = parseSelections(reader, variables);

  return isSelected ? { kind: 'inline', selections } : null;
}

// Reads the directives here, and answers whether they leave the selection in.
function isIncluded(reader: Reader, variables: Readonly<Record<string, unknown>>): boolean {
  let isSelected = true;

  while (reader.peek() === '@') {
    reader.read();

    const name = reader.read();
    const condition = parseArguments(reader, variables)['if'];

    if ((name === 'skip' && condition === true) || (name === 'include' && condition !== true)) {
      isSelected = false;
    }
  }

  return isSelected;
}
