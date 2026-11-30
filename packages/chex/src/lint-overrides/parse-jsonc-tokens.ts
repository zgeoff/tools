export interface JSONCToken {
  readonly kind: 'string' | 'other';

  // A string's content, or the token's own text.
  readonly text: string;

  // The 1-based line the token starts on.
  readonly line: number;
}

// Reads the tokens of a JSON file that holds comments and trailing commas, as oxlint accepts. The
// comments are dropped.
export function parseJSONCTokens(path: string, text: string): JSONCToken[] {
  const tokens: JSONCToken[] = [];
  let line = 1;
  let index = 0;

  const advance = (end: number): number => {
    const start = line;

    for (let at = index; at < end; at += 1) {
      if (text.charAt(at) === '\n') {
        line += 1;
      }
    }

    index = end;

    return start;
  };

  while (index < text.length) {
    const character = text.charAt(index);
    const next = text.charAt(index + 1);

    if (/\s/u.test(character)) {
      advance(index + 1);
    } else if (character === '/' && (next === '/' || next === '*')) {
      const close = next === '/' ? text.indexOf('\n', index) : text.indexOf('*/', index + 2);
      const end = close === -1 ? text.length : close;
      const after = next === '/' || close === -1 ? end : end + 2;

      advance(after);
    } else if (character === '"') {
      const end = getStringEnd(path, text, index);
      const body = parseString(path, text.slice(index, end));
      const start = advance(end);

      tokens.push({ kind: 'string', text: body, line: start });
    } else {
      const word = /^[\w.+-]+/u.exec(text.slice(index))?.[0] ?? character;
      const start = advance(index + word.length);

      tokens.push({ kind: 'other', text: word, line: start });
    }
  }

  return tokens;
}

function getStringEnd(path: string, text: string, start: number): number {
  for (let index = start + 1; index < text.length; index += 1) {
    const character = text.charAt(index);

    if (character === '\\') {
      index += 1;
    } else if (character === '"') {
      return index + 1;
    }
  }

  throw new Error(`cannot parse ${path}: a string never closes`);
}

function parseString(path: string, literal: string): string {
  try {
    return String(JSON.parse(literal));
  } catch (error) {
    throw new Error(
      `cannot parse ${path}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}
