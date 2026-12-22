import typeWrappers from './type-wrappers.js';

export default function unwrapTypeWrappers(node) {
  let current = node;

  while (typeWrappers.has(current.type)) {
    current = current.expression;
  }

  return current;
}
