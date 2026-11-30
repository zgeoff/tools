import findVariable from './find-variable.js';
import probePlaywrightTestExport from './probe-playwright-test-export.js';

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
  'step',
  'describe',
  'serial',
  'parallel',
  'beforeEach',
  'afterEach',
  'beforeAll',
  'afterAll',
]);

function probeTestCall(context, callee) {
  const target = toInnerExpression(callee);

  if (target.type === 'Identifier') {
    return probePlaywrightTest(context, target, new Set());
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

function probePlaywrightTest(context, identifier, visited) {
  const variable = findVariable(context, identifier);

  if (variable === null || variable.defs.length !== 1 || visited.has(variable)) {
    return false;
  }

  visited.add(variable);

  const [definition] = variable.defs;

  if (definition.type === 'ImportBinding') {
    return probeImportedTest(context, definition);
  }

  return (
    definition.type === 'Variable' &&
    definition.parent.kind === 'const' &&
    definition.node.id.type === 'Identifier' &&
    definition.node.init !== null &&
    probeExtendCall(context, definition.node.init, visited)
  );
}

const playwrightSource = '@playwright/test';

function probeImportedTest(context, definition) {
  const specifier = definition.node;
  const declaration = definition.parent;
  const source = declaration.source.value;
  const isLocal = source.startsWith('./') || source.startsWith('../');

  return (
    declaration.importKind !== 'type' &&
    specifier.type === 'ImportSpecifier' &&
    specifier.importKind !== 'type' &&
    readImportedName(specifier) === 'test' &&
    (source === playwrightSource ||
      (isLocal && probePlaywrightTestExport(context.physicalFilename, source)))
  );
}

function readImportedName(specifier) {
  return specifier.imported.type === 'Identifier'
    ? specifier.imported.name
    : specifier.imported.value;
}

function probeExtendCall(context, node, visited) {
  const call = toInnerExpression(node);

  if (call.type !== 'CallExpression') {
    return false;
  }

  const callee = toInnerExpression(call.callee);

  if (
    callee.type !== 'MemberExpression' ||
    callee.computed ||
    callee.property.type !== 'Identifier' ||
    callee.property.name !== 'extend'
  ) {
    return false;
  }

  const base = toInnerExpression(callee.object);

  return base.type === 'Identifier'
    ? probePlaywrightTest(context, base, visited)
    : probeExtendCall(context, base, visited);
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
    probeExtendCall(context, call, new Set())
  );
}

function isDestructured(param) {
  return (
    param.type === 'ObjectPattern' ||
    (param.type === 'AssignmentPattern' && param.left.type === 'ObjectPattern')
  );
}
