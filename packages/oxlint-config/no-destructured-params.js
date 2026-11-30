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
          index === 0 &&
          param.type === 'ObjectPattern' &&
          !param.properties.some((property) => property.type === 'RestElement') &&
          probePlaywrightCallback(context, node);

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
    return probeTestCall(context, parent, callback);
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

// where each form of Playwright's test API takes the function that receives fixtures: the last
// argument of a test or a hook, or the first argument of a `(condition, description)` call
const callbackPositions = new Map([
  ['', isTestBody],
  ['only', isTestBody],
  ['fail.only', isTestBody],
  ['skip', (call, index) => isTestBody(call, index) || isCondition(call, index)],
  ['fixme', (call, index) => isTestBody(call, index) || isCondition(call, index)],
  ['fail', (call, index) => isTestBody(call, index) || isCondition(call, index)],
  ['slow', isCondition],
  ['beforeEach', isHookBody],
  ['afterEach', isHookBody],
  ['beforeAll', isHookBody],
  ['afterAll', isHookBody],
]);

function probeTestCall(context, call, fn) {
  const members = [];
  let target = toInnerExpression(call.callee);

  while (
    target.type === 'MemberExpression' &&
    !target.computed &&
    target.property.type === 'Identifier'
  ) {
    members.unshift(target.property.name);
    target = toInnerExpression(target.object);
  }

  const isCallbackPosition = callbackPositions.get(members.join('.'));

  return (
    isCallbackPosition !== undefined &&
    isCallbackPosition(call, call.arguments.indexOf(fn)) &&
    probePlaywrightTest(context, target)
  );
}

function toInnerExpression(node) {
  return wrapperTypes.has(node.type) ? toInnerExpression(node.expression) : node;
}

function isTestBody(call, index) {
  return (
    (index === 1 && call.arguments.length === 2 && !isFunction(call.arguments[0])) ||
    (index === 2 &&
      call.arguments.length === 3 &&
      toInnerExpression(call.arguments[1]).type === 'ObjectExpression')
  );
}

function isFunction(node) {
  const type = toInnerExpression(node).type;

  return type === 'ArrowFunctionExpression' || type === 'FunctionExpression';
}

function isCondition(call, index) {
  return (
    index === 0 &&
    (call.arguments.length === 1 || (call.arguments.length === 2 && !isFunction(call.arguments[1])))
  );
}

// Playwright registers only the first function of a hook, so a function after it is not called
// with fixtures
function isHookBody(call, index) {
  return (
    index === call.arguments.length - 1 &&
    (index === 0 || (index === 1 && !isFunction(call.arguments[0])))
  );
}

function probeFixtureValue(context, fn) {
  const isTuple =
    fn.parent.type === 'ArrayExpression' &&
    fn.parent.elements.length === 2 &&
    fn.parent.elements[0] === fn &&
    fn.parent.elements[1] !== null &&
    toInnerExpression(fn.parent.elements[1]).type === 'ObjectExpression';
  const entry = isTuple ? toOuterExpression(fn.parent) : fn;
  const property = entry.parent;

  if (
    property.type !== 'Property' ||
    property.value !== entry ||
    property.kind !== 'init' ||
    property.parent.type !== 'ObjectExpression'
  ) {
    return false;
  }

  const fixtures = toOuterExpression(property.parent);
  const call = fixtures.parent;

  return (
    call.type === 'CallExpression' &&
    call.arguments[0] === fixtures &&
    probePlaywrightExtend(context, call.callee)
  );
}

function probePlaywrightExtend(context, callee) {
  const target = toInnerExpression(callee);

  return (
    target.type === 'MemberExpression' &&
    !target.computed &&
    target.property.type === 'Identifier' &&
    target.property.name === 'extend' &&
    probePlaywrightTest(context, target.object)
  );
}

function isDestructured(param) {
  return (
    param.type === 'ObjectPattern' ||
    (param.type === 'AssignmentPattern' && param.left.type === 'ObjectPattern')
  );
}
