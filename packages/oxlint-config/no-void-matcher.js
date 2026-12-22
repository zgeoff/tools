import typeWrappers from './type-wrappers.js';
import unwrapTypeWrappers from './unwrap-type-wrappers.js';

const noVoidMatcher = {
  meta: {
    type: 'problem',
    messages: {
      voided:
        '`void` lets this test move on, so the assertion may never run. Write `await expect(…)…` instead.',
    },
    schema: [],
  },
  create(context) {
    return {
      UnaryExpression(node) {
        if (node.operator === 'void' && isMatcherChain(node.argument)) {
          context.report({ node, messageId: 'voided' });
        }
      },
    };
  },
};

export default noVoidMatcher;

function isMatcherChain(node) {
  let current = node;

  for (;;) {
    if (typeWrappers.has(current.type)) {
      current = current.expression;
    } else if (current.type === 'MemberExpression') {
      current = current.object;
    } else if (current.type === 'TaggedTemplateExpression') {
      current = current.tag;
    } else if (current.type === 'CallExpression') {
      if (isExpect(current.callee)) {
        return true;
      }

      current = current.callee;
    } else {
      return false;
    }
  }
}

function isExpect(node) {
  const callee = unwrapTypeWrappers(node);

  return callee.type === 'Identifier' && callee.name === 'expect';
}
