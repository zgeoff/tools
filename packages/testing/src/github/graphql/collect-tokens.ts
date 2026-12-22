export interface Token {
  readonly kind: 'name' | 'number' | 'string' | 'punctuator';
  readonly text: string;
}

// Spaces, commas and comments are matched and dropped.
const pattern =
  /(?<skipped>[\s,]+|#[^\n\r]*)|(?<block>"""(?:\\"""|[^"]|"(?!""))*""")|(?<string>"(?:\\.|[^"\\\n\r])*")|(?<name>[_A-Za-z]\w*)|(?<number>-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?)|(?<punctuator>\.\.\.|[!$&()/:=@[\]{|}])|(?<unknown>.)/gu;

// The tokens of a GraphQL document, or null when it holds a character that starts none.
export function collectTokens(source: string): readonly Token[] | null {
  const tokens: Token[] = [];

  for (const match of source.matchAll(pattern)) {
    const groups = match.groups ?? {};

    if (groups['unknown'] !== undefined) {
      return null;
    }

    if (groups['block'] !== undefined) {
      tokens.push({ kind: 'string', text: groups['block'].slice(3, -3) });
    } else if (groups['string'] !== undefined) {
      tokens.push({ kind: 'string', text: String(JSON.parse(groups['string'])) });
    } else if (groups['name'] !== undefined) {
      tokens.push({ kind: 'name', text: groups['name'] });
    } else if (groups['number'] !== undefined) {
      tokens.push({ kind: 'number', text: groups['number'] });
    } else if (groups['punctuator'] !== undefined) {
      tokens.push({ kind: 'punctuator', text: groups['punctuator'] });
    }
  }

  return tokens;
}
