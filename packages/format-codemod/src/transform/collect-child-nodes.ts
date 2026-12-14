import type { ASTNode } from '../types.ts';
import { isASTNode } from './is-ast-node.ts';

export function collectChildNodes(node: ASTNode): ASTNode[] {
  const children: ASTNode[] = [];

  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'parent') {
      continue;
    }

    const value = node[key];

    if (Array.isArray(value)) {
      for (const item of value) {
        if (isASTNode(item)) {
          children.push(item);
        }
      }
    } else if (isASTNode(value)) {
      children.push(value);
    }
  }

  return children;
}
