import type { Token } from './collect-tokens.ts';

export interface Reader {
  // The text of the next token, or nothing at the end.
  readonly peek: () => string;
  readonly peekKind: () => Token['kind'] | undefined;

  // Takes the next token. Reading past the end marks the document broken.
  readonly read: () => string;
  readonly skipTo: (text: string) => void;
  readonly isDone: () => boolean;
  readonly isBroken: () => boolean;
}

export function buildReader(tokens: readonly Token[]): Reader {
  let at = 0;
  let broken = false;

  const read = () => {
    const token = tokens[at];

    at += 1;
    broken ||= token === undefined;

    return token?.text ?? '';
  };

  const peek = () => tokens[at]?.text ?? '';

  return {
    peek,
    peekKind: () => tokens[at]?.kind,
    read,

    // Over a definition's variables and directives, whose braces are all inside parentheses.
    skipTo: (text) => {
      let depth = 0;

      while (at < tokens.length && (depth > 0 || peek() !== text)) {
        const next = read();

        depth += Number(next === '(') - Number(next === ')');
      }
    },
    isDone: () => at >= tokens.length,
    isBroken: () => broken,
  };
}
