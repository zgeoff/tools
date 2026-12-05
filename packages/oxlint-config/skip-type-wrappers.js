const typeWrappers = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

// `Date!.now()` and `(Bun as typeof Bun).spawn` read the same member as the bare forms
export default function skipTypeWrappers(node) {
  let current = node;

  while (typeWrappers.has(current.parent.type)) {
    current = current.parent;
  }

  return current;
}
