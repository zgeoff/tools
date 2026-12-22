import type { Reader } from './build-reader.ts';
import { parseArguments, parseValue } from './parse-arguments.ts';

// The defaults of the variables declared in the parentheses that may start here.
export function parseVariableDefaults(reader: Reader): Record<string, unknown> {
  if (reader.peek() !== '(') {
    return {};
  }

  reader.read();

  const defaults: [string, unknown][] = [];

  while (!reader.isDone() && reader.peek() !== ')') {
    reader.read();

    const name = reader.read();

    reader.read();

    // The type: names, brackets and bangs.
    while (reader.peekKind() === 'name' || ['[', ']', '!'].includes(reader.peek())) {
      reader.read();
    }

    if (reader.peek() === '=') {
      reader.read();
      defaults.push([name, parseValue(reader, {})]);
    }

    while (reader.peek() === '@') {
      reader.read();
      reader.read();

      parseArguments(reader, {});
    }
  }

  reader.read();

  return Object.fromEntries(defaults);
}
