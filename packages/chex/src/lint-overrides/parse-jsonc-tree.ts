import type { JSONCToken } from './parse-jsonc-tokens.ts';
import { parseJSONCTokens } from './parse-jsonc-tokens.ts';

export type JSONCNode =
  | { readonly kind: 'object'; readonly entries: readonly JSONCEntry[] }
  | { readonly kind: 'array'; readonly items: readonly JSONCNode[] }
  | { readonly kind: 'literal'; readonly text: string; readonly line: number };

// Reads a JSON file that holds comments and trailing commas into a tree that keeps each key's line.
export function parseJSONCTree(path: string, text: string): JSONCNode {
  const tokens = parseJSONCTokens(path, text);
  const cursor = { index: 0 };
  const root = parseNode(path, tokens, cursor);

  if (cursor.index < tokens.length) {
    throw new Error(`cannot parse ${path}: unexpected text after the first value`);
  }

  return root;
}

interface Cursor {
  index: number;
}

function parseNode(path: string, tokens: readonly JSONCToken[], cursor: Cursor): JSONCNode {
  const token = tokens[cursor.index];

  if (token === undefined) {
    throw new Error(`cannot parse ${path}: the file ends inside a value`);
  }

  cursor.index += 1;

  if (token.kind === 'other' && token.text === '{') {
    return { kind: 'object', entries: parseEntries(path, tokens, cursor) };
  }

  if (token.kind === 'other' && token.text === '[') {
    return { kind: 'array', items: parseItems(path, tokens, cursor) };
  }

  return { kind: 'literal', text: token.text, line: token.line };
}

export interface JSONCEntry {
  readonly key: string;
  readonly line: number;
  readonly value: JSONCNode;
}

function parseEntries(path: string, tokens: readonly JSONCToken[], cursor: Cursor): JSONCEntry[] {
  const entries: JSONCEntry[] = [];

  for (;;) {
    const key = tokens[cursor.index];

    if (key === undefined) {
      throw new Error(`cannot parse ${path}: an object never closes`);
    }

    cursor.index += 1;

    if (key.kind === 'other' && key.text === '}') {
      return entries;
    }

    if (key.kind === 'other' && key.text === ',') {
      continue;
    }

    if (key.kind !== 'string' || tokens[cursor.index]?.text !== ':') {
      throw new Error(`cannot parse ${path}: line ${key.line} holds no key`);
    }

    cursor.index += 1;

    entries.push({ key: key.text, line: key.line, value: parseNode(path, tokens, cursor) });
  }
}

function parseItems(path: string, tokens: readonly JSONCToken[], cursor: Cursor): JSONCNode[] {
  const items: JSONCNode[] = [];

  for (;;) {
    const next = tokens[cursor.index];

    if (next === undefined) {
      throw new Error(`cannot parse ${path}: an array never closes`);
    }

    if (next.kind === 'other' && next.text === ']') {
      cursor.index += 1;

      return items;
    }

    if (next.kind === 'other' && next.text === ',') {
      cursor.index += 1;
    } else {
      items.push(parseNode(path, tokens, cursor));
    }
  }
}
