import { buildReader } from './build-reader.ts';
import { collectTokens } from './collect-tokens.ts';
import type { Token } from './collect-tokens.ts';
import { parseSelections } from './parse-selections.ts';
import type { Selection } from './parse-selections.ts';
import { parseVariableDefaults } from './parse-variable-defaults.ts';
import type { Field, Operation, OperationRefusal } from './types.ts';

// The operation a request runs: the one operationName names, or the document's only one. Fragments
// are put in place. null for a document that is not GraphQL.
export function parseOperation(
  query: string,
  variables: Readonly<Record<string, unknown>>,
  operationName?: string,
): Operation | OperationRefusal | null {
  const tokens = collectTokens(query);

  if (tokens === null) {
    return null;
  }

  const read = parseDocument(tokens, variables);

  if (read === null) {
    return null;
  }

  const picked = pickOperation(read.operations, operationName);

  if ('refusal' in picked) {
    return picked;
  }

  // A default stands for a variable the request leaves out, so the document is read again with it.
  const filled = parseDocument(tokens, { ...picked.defaults, ...variables });
  const operation = filled?.operations[read.operations.indexOf(picked)];

  return filled === null || operation === undefined
    ? null
    : {
        type: operation.type,
        fields: collectFields(operation.selections, filled.fragments, new Set()),
      };
}

interface ParsedOperation {
  readonly type: Operation['type'];
  readonly name: string;
  readonly defaults: Readonly<Record<string, unknown>>;
  readonly selections: readonly Selection[];
}

interface ParsedDocument {
  readonly operations: readonly ParsedOperation[];
  readonly fragments: ReadonlyMap<string, readonly Selection[]>;
}

// null for a document that is not GraphQL, or that holds no operation.
function parseDocument(
  tokens: readonly Token[],
  variables: Readonly<Record<string, unknown>>,
): ParsedDocument | null {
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
      const defaults = parseVariableDefaults(reader);

      reader.skipTo('{');

      const selections = parseSelections(reader, variables);

      operations.push({ type: head, name, defaults, selections });
    } else {
      return null;
    }
  }

  return operations.length === 0 || reader.isBroken() ? null : { operations, fragments };
}

function pickOperation(
  operations: readonly ParsedOperation[],
  operationName: string | undefined,
): ParsedOperation | OperationRefusal {
  if (operationName !== undefined) {
    const named = operations.find((candidate) => candidate.name === operationName);

    return named ?? { refusal: `No operation named "${operationName}"` };
  }

  const [only, ...others] = operations;

  return only !== undefined && others.length === 0
    ? only
    : { refusal: 'An operation name is required' };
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
