import { parseSync, rawTransferSupported } from 'oxc-parser';
import type { ParserOptions } from 'oxc-parser';
import type { ParsedSource } from '../types.ts';
import { isASTNode } from './is-ast-node.ts';

// Oxc exposes the runtime check but omits the experimental option from ParserOptions.
const rawOptions: ParserOptions & { experimentalRawTransfer: true } = {
  experimentalRawTransfer: true,
};

export function parseSource(source: string, filename: string): ParsedSource | string {
  if (rawTransferSupported()) {
    try {
      const parsed = parseSync(filename, source, rawOptions);

      if (parsed.errors.length === 0 && isASTNode(parsed.program)) {
        return { program: parsed.program, comments: parsed.comments };
      }
    } catch {
      // Raw transfer recurses through the tree and can overflow on long member chains.
    }
  }

  // Keep the default parser's diagnostics on every runtime.
  const parsed = parseSync(filename, source);
  const [firstError] = parsed.errors;

  if (firstError !== undefined) {
    return firstError.message;
  }

  if (!isASTNode(parsed.program)) {
    throw new TypeError('oxc-parser returned a malformed program node');
  }

  return { program: parsed.program, comments: parsed.comments };
}
