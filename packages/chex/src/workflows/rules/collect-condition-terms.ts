// The terms of an `if` that GitHub runs only when every term holds, lower-cased and without the
// whitespace outside quoted values, or undefined when the condition is no plain conjunction: an
// `||` outside brackets lets a run through without its other terms.
export function collectConditionTerms(condition: unknown): string[] | undefined {
  if (condition === undefined) {
    return [];
  }

  if (typeof condition === 'boolean') {
    return [String(condition)];
  }

  if (typeof condition !== 'string') {
    return undefined;
  }

  const text = condition.trim();
  const body = text.startsWith('${{') && text.endsWith('}}') ? text.slice(3, -2) : text;

  return body.includes('${{') ? undefined : collectTerms(body);
}

function collectTerms(expression: string): string[] | undefined {
  const text = toUnbracketed(expression.trim());

  if (splitOutsideBrackets(text, '||').length > 1) {
    return undefined;
  }

  const parts = splitOutsideBrackets(text, '&&');

  if (parts.length === 1) {
    return [toNormalizedTerm(text)];
  }

  const terms = parts.map((part) => collectTerms(part));

  return terms.every((term) => term !== undefined) ? terms.flat() : undefined;
}

function toUnbracketed(text: string): string {
  return text.startsWith('(') && isClosedAtEnd(text)
    ? toUnbracketed(text.slice(1, -1).trim())
    : text;
}

// Whether the bracket that opens the text closes at its last character.
function isClosedAtEnd(text: string): boolean {
  let depth = 0;
  let isInString = false;

  // The brackets and quotes are ASCII, so a loop over UTF-16 code units finds them.
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === "'") {
      isInString = !isInString;
    } else if (!isInString && (character === '(' || character === '[')) {
      depth += 1;
    } else if (!isInString && (character === ')' || character === ']')) {
      depth -= 1;
    }

    if (depth === 0 && index < text.length - 1) {
      return false;
    }
  }

  return depth === 0;
}

function splitOutsideBrackets(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let isInString = false;
  let start = 0;

  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index);

    if (character === "'") {
      isInString = !isInString;
    } else if (!isInString && (character === '(' || character === '[')) {
      depth += 1;
    } else if (!isInString && (character === ')' || character === ']')) {
      depth -= 1;
    } else if (!isInString && depth === 0 && text.startsWith(separator, index)) {
      parts.push(text.slice(start, index));

      start = index + separator.length;
      index += separator.length - 1;
    }
  }

  parts.push(text.slice(start));

  return parts;
}

// GitHub compares strings without regard to case, and a space inside a quoted value is part of it.
function toNormalizedTerm(text: string): string {
  let isInString = false;
  let term = '';

  for (const character of text.toLowerCase()) {
    if (character === "'") {
      isInString = !isInString;
    }

    if (isInString || character === "'" || !/\s/u.test(character)) {
      term += character;
    }
  }

  return term;
}
