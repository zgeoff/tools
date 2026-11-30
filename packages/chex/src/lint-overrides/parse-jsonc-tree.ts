import { JSONCSyntaxError } from './jsonc-syntax-error.ts';
import type { JSONCToken } from './parse-jsonc-tokens.ts';
import { parseJSONCTokens } from './parse-jsonc-tokens.ts';

export type JSONCNode =
  | { readonly kind: 'object'; readonly entries: readonly JSONCEntry[] }
  | { readonly kind: 'array'; readonly items: readonly JSONCNode[] }
  | { readonly kind: 'literal'; readonly text: string; readonly line: number };

export type JSONCTreeResult =
  | { readonly isValid: true; readonly root: JSONCNode }
  | { readonly isValid: false; readonly reason: string };

// Reads a JSON file that holds comments and trailing commas into a tree that keeps each key's line,
// and refuses what oxlint refuses, such as `undefined` or a missing comma.
export function parseJSONCTree(text: string): JSONCTreeResult {
  try {
    const tokens = parseJSONCTokens(text);
    const cursor = { index: 0 };
    const root = parseNode(tokens, cursor);

    if (cursor.index < tokens.length) {
      throw new JSONCSyntaxError('unexpected text after the first value');
    }

    return { isValid: true, root };
  } catch (error) {
    if (error instanceof JSONCSyntaxError) {
      return { isValid: false, reason: error.message };
    }

    throw error;
  }
}

interface Cursor {
  index: number;
}

const bareValuePattern = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)$/u;

function parseNode(tokens: readonly JSONCToken[], cursor: Cursor): JSONCNode {
  const token = tokens[cursor.index];

  if (token === undefined) {
    throw new JSONCSyntaxError('the file ends inside a value');
  }

  cursor.index += 1;

  if (token.kind === 'other' && token.text === '{') {
    return { kind: 'object', entries: parseEntries(tokens, cursor) };
  }

  if (token.kind === 'other' && token.text === '[') {
    return { kind: 'array', items: parseItems(tokens, cursor) };
  }

  if (token.kind === 'other' && !bareValuePattern.test(token.text)) {
    throw new JSONCSyntaxError(`line ${token.line} holds \`${token.text}\`, which is no value`);
  }

  return { kind: 'literal', text: token.text, line: token.line };
}

export interface JSONCEntry {
  readonly key: string;
  readonly line: number;
  readonly value: JSONCNode;
}

function parseEntries(tokens: readonly JSONCToken[], cursor: Cursor): JSONCEntry[] {
  const entries: JSONCEntry[] = [];

  for (;;) {
    const key = tokens[cursor.index];

    if (key === undefined) {
      throw new JSONCSyntaxError('an object never closes');
    }

    cursor.index += 1;

    if (key.kind === 'other' && key.text === '}') {
      return entries;
    }

    if (key.kind !== 'string' || tokens[cursor.index]?.text !== ':') {
      throw new JSONCSyntaxError(`line ${key.line} holds no key`);
    }

    cursor.index += 1;

    entries.push({ key: key.text, line: key.line, value: parseNode(tokens, cursor) });

    skipSeparator(tokens, cursor, '}');
  }
}

// After a value, takes the comma that separates it from the next one, and leaves the closing token
// for the caller.
function skipSeparator(tokens: readonly JSONCToken[], cursor: Cursor, closer: string): void {
  const next = tokens[cursor.index];

  if (next?.kind === 'other' && next.text === ',') {
    cursor.index += 1;
  } else if (next !== undefined && !(next.kind === 'other' && next.text === closer)) {
    throw new JSONCSyntaxError(`line ${next.line} holds no comma or \`${closer}\``);
  }
}

function parseItems(tokens: readonly JSONCToken[], cursor: Cursor): JSONCNode[] {
  const items: JSONCNode[] = [];

  for (;;) {
    const next = tokens[cursor.index];

    if (next === undefined) {
      throw new JSONCSyntaxError('an array never closes');
    }

    if (next.kind === 'other' && next.text === ']') {
      cursor.index += 1;

      return items;
    }

    items.push(parseNode(tokens, cursor));

    skipSeparator(tokens, cursor, ']');
  }
}
