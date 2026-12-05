const typeWrappers = new Set([
  'ChainExpression',
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

// `Date!.now()`, `(Bun as typeof Bun).spawn` and `(globalThis?.Bun).file` read the same member as
// the bare forms
export default function skipTypeWrappers(node) {
  let current = node;

  while (typeWrappers.has(current.parent.type)) {
    current = current.parent;
  }

  return current;
}
