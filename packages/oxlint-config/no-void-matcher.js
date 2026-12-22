import findStaticKey from './find-static-key.js';
import findVariable from './find-variable.js';
import getImportedName from './get-imported-name.js';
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
        if (node.operator === 'void' && isMatcherChain(context, node.argument)) {
          context.report({ node, messageId: 'voided' });
        }
      },
    };
  },
};

export default noVoidMatcher;

function isMatcherChain(context, node) {
  let current = node;

  for (;;) {
    if (typeWrappers.has(current.type)) {
      current = current.expression;
    } else if (current.type === 'MemberExpression') {
      current = current.object;
    } else if (current.type === 'CallExpression') {
      if (isExpect(context, current.callee)) {
        return true;
      }

      current = current.callee;
    } else {
      return false;
    }
  }
}

function isExpect(context, node) {
  const callee = unwrapTypeWrappers(node);

  if (callee.type === 'MemberExpression') {
    return (
      findStaticKey(callee) === 'expect' &&
      isNamespaceImport(context, unwrapTypeWrappers(callee.object))
    );
  }

  if (callee.type !== 'Identifier') {
    return false;
  }

  const definition = findVariable(context, callee)?.defs[0];

  if (definition?.type === 'ImportBinding' && definition.node.type === 'ImportSpecifier') {
    return callee.name === 'expect' || getImportedName(definition.node) === 'expect';
  }

  return callee.name === 'expect' && !isOwnFunction(definition);
}

function isNamespaceImport(context, node) {
  return (
    node.type === 'Identifier' &&
    findVariable(context, node)?.defs[0].node.type === 'ImportNamespaceSpecifier'
  );
}

// a function written in this file is no assertion library; any other `expect`, such as one taken
// from a test context, may be
function isOwnFunction(definition) {
  if (definition?.type === 'FunctionName') {
    return true;
  }

  const value = definition?.type === 'Variable' ? definition.node.init?.type : undefined;

  return value === 'ArrowFunctionExpression' || value === 'FunctionExpression';
}
