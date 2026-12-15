import type { ASTNode, Edit, ParsedSource, SourceFile } from '../types.ts';
import { collectChildNodes } from './collect-child-nodes.ts';
import { planGapEdit } from './plan-gap-edit.ts';
import { shouldHaveBlankLine } from './should-have-blank-line.ts';

export function buildEditsFromAST(source: string, parsed: ParsedSource): Edit[] {
  const file: SourceFile = { source, comments: parsed.comments };
  const pending = [parsed.program];
  const edits: Edit[] = [];

  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    const body = findStatementList(node);

    if (body !== null) {
      for (const edit of buildPairEdits(file, node, body)) {
        edits.push(edit);
      }
    }

    const children = collectChildNodes(node);

    for (let index = children.length - 1; index >= 0; index--) {
      const child = children[index];

      if (child !== undefined) {
        pending.push(child);
      }
    }
  }

  return edits.toSorted((first, second) => second.start - first.start);
}

function findStatementList(node: ASTNode): readonly ASTNode[] | null {
  const hasBlockBody =
    node.type === 'Program' || node.type === 'BlockStatement' || node.type === 'ClassBody';

  if (hasBlockBody && isStatementList(node.body)) {
    return node.body;
  }

  if (node.type === 'SwitchCase' && isStatementList(node.consequent)) {
    return node.consequent;
  }

  return null;
}

function isStatementList(body: ASTNode['body']): body is readonly ASTNode[] {
  return Array.isArray(body);
}

function buildPairEdits(file: SourceFile, container: ASTNode, body: readonly ASTNode[]): Edit[] {
  const edits: Edit[] = [];

  for (let index = 0; index < body.length - 1; index++) {
    const previous = body[index];
    const next = body[index + 1];

    if (previous !== undefined && next !== undefined && !isImportPair(previous, next)) {
      const pad =
        shouldHaveBlankLine(container, previous, next) ||
        isMultiline(file.source, previous) ||
        isMultiline(file.source, next);

      const edit = planGapEdit({ file, previous, next, pad });

      if (edit !== null) {
        edits.push(edit);
      }
    }
  }

  return edits;
}

// the interior of an import block belongs to the import sorter, which would
// reorder or strip any edit made there
function isImportPair(previous: ASTNode, next: ASTNode): boolean {
  return previous.type === 'ImportDeclaration' && next.type === 'ImportDeclaration';
}

function isMultiline(source: string, node: ASTNode): boolean {
  return (
    typeof node.start === 'number' &&
    typeof node.end === 'number' &&
    source.slice(node.start, node.end).includes('\n')
  );
}
