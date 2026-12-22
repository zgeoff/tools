import findStaticKey from './find-static-key.js';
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

// `expect(…)`, or Playwright's and Vitest's `expect.poll(…)`, which returns a promise too
function isExpect(node) {
  const callee = unwrapTypeWrappers(node);

  if (callee.type === 'MemberExpression') {
    return findStaticKey(callee) === 'poll' && isExpectName(unwrapTypeWrappers(callee.object));
  }

  return isExpectName(callee);
}

function isExpectName(node) {
  return node.type === 'Identifier' && node.name === 'expect';
}
