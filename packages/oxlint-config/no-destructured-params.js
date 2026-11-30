import probePlaywrightTest from './probe-playwright-test.js';

const noDestructuredParams = {
  meta: {
    type: 'suggestion',
    messages: {
      destructured:
        'Accept the parameter whole instead of destructuring it in the signature. Only the first parameter of a Playwright test, hook or fixture callback may be destructured, since Playwright reads fixture names from it.',
    },
    schema: [],
  },
  create(context) {
    const reportParams = (node) => {
      for (const [index, param] of node.params.entries()) {
        const isFixtureParam =
          index === 0 && param.type === 'ObjectPattern' && probePlaywrightCallback(context, node);

        if (isDestructured(param) && !isFixtureParam) {
          context.report({ node: param, messageId: 'destructured' });
        }
      }
    };

    return {
      FunctionDeclaration: reportParams,
      FunctionExpression: reportParams,
      ArrowFunctionExpression: reportParams,
    };
  },
};

export default noDestructuredParams;

function probePlaywrightCallback(context, fn) {
  const callback = toOuterExpression(fn);
  const parent = callback.parent;

  if (parent.type === 'CallExpression' && parent.arguments.includes(callback)) {
    return probeTestCall(context, parent.callee);
  }

  return probeFixtureValue(context, callback);
}

const wrapperTypes = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'ParenthesizedExpression',
]);

function toOuterExpression(node) {
  const parent = node.parent;

  return wrapperTypes.has(parent.type) && parent.expression === node
    ? toOuterExpression(parent)
    : node;
}

const testMembers = new Set([
  'only',
  'skip',
  'fixme',
  'slow',
  'fail',
  'beforeEach',
  'afterEach',
  'beforeAll',
  'afterAll',
]);

function probeTestCall(context, callee) {
  const target = toInnerExpression(callee);

  if (target.type === 'Identifier') {
    return probePlaywrightTest(context, target);
  }

  return (
    target.type === 'MemberExpression' &&
    !target.computed &&
    target.property.type === 'Identifier' &&
    testMembers.has(target.property.name) &&
    probeTestCall(context, target.object)
  );
}

function toInnerExpression(node) {
  return wrapperTypes.has(node.type) ? toInnerExpression(node.expression) : node;
}

function probeFixtureValue(context, fn) {
  const entry =
    fn.parent.type === 'ArrayExpression' && fn.parent.elements[0] === fn
      ? toOuterExpression(fn.parent)
      : fn;
  const property = entry.parent;

  if (property.type !== 'Property' || property.value !== entry) {
    return false;
  }

  if (property.parent.type !== 'ObjectExpression') {
    return false;
  }

  const fixtures = toOuterExpression(property.parent);
  const call = fixtures.parent;

  return (
    call.type === 'CallExpression' &&
    call.arguments.includes(fixtures) &&
    probePlaywrightExtendCall(context, call)
  );
}

function probePlaywrightExtendCall(context, call) {
  const callee = toInnerExpression(call.callee);

  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'extend' &&
    probePlaywrightTest(context, callee.object)
  );
}

function isDestructured(param) {
  return (
    param.type === 'ObjectPattern' ||
    (param.type === 'AssignmentPattern' && param.left.type === 'ObjectPattern')
  );
}
