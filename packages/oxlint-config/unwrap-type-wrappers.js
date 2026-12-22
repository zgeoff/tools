const typeWrappers = new Set([
  'ChainExpression',
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSInstantiationExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

export default function unwrapTypeWrappers(node) {
  let current = node;

  while (typeWrappers.has(current.type)) {
    current = current.expression;
  }

  return current;
}
