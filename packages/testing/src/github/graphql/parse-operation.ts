import { buildReader } from './build-reader.ts';
import { collectTokens } from './collect-tokens.ts';
import { parseSelections } from './parse-selections.ts';
import type { Selection } from './parse-selections.ts';
import type { Field, Operation } from './types.ts';

interface ParsedOperation {
  readonly type: Operation['type'];
  readonly name: string;
  readonly selections: readonly Selection[];
}

// The operation a request runs: the one operationName names, or the document's only one. Fragments
// are put in place. null for a document that is not GraphQL.
export function parseOperation(
  query: string,
  variables: Readonly<Record<string, unknown>>,
  operationName?: string,
): Operation | null {
  const tokens = collectTokens(query);

  if (tokens === null) {
    return null;
  }

  const reader = buildReader(tokens);

  const fragments = new Map<string, readonly Selection[]>();

  const operations: ParsedOperation[] = [];

  while (!reader.isDone()) {
    const head = reader.peek() === '{' ? 'query' : reader.read();

    if (head === 'fragment') {
      const name = reader.read();

      reader.skipTo('{');
      fragments.set(name, parseSelections(reader, variables));
    } else if (head === 'query' || head === 'mutation' || head === 'subscription') {
      const name = reader.peek() === '{' || reader.peek() === '(' ? '' : reader.read();

      reader.skipTo('{');
      operations.push({ type: head, name, selections: parseSelections(reader, variables) });
    } else {
      return null;
    }
  }

  const operation =
    operations.find((candidate) => candidate.name === operationName) ?? operations[0];

  return operation === undefined || reader.isBroken()
    ? null
    : { type: operation.type, fields: collectFields(operation.selections, fragments, new Set()) };
}

function collectFields(
  selections: readonly Selection[],
  fragments: ReadonlyMap<string, readonly Selection[]>,
  spread: ReadonlySet<string>,
): Field[] {
  return selections.flatMap((selection) => {
    if (selection.kind === 'field') {
      const { kind: _kind, selections: inner, ...field } = selection;

      return [{ ...field, fields: collectFields(inner, fragments, spread) }];
    }

    if (selection.kind === 'inline') {
      return collectFields(selection.selections, fragments, spread);
    }

    // A fragment that spreads itself is not GraphQL, and is read once.
    return spread.has(selection.name)
      ? []
      : collectFields(
          fragments.get(selection.name) ?? [],
          fragments,
          new Set([...spread, selection.name]),
        );
  });
}
