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

const typeWrappers = new Set([
  'ChainExpression',
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

// walks from the outermost call or member towards the root, looking for the `expect(…)` call
function isMatcherChain(node) {
  let current = node;

  for (;;) {
    if (typeWrappers.has(current.type)) {
      current = current.expression;
    } else if (current.type === 'MemberExpression') {
      current = current.object;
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
  let current = node;

  while (typeWrappers.has(current.type)) {
    current = current.expression;
  }

  return current.type === 'Identifier' && current.name === 'expect';
}
