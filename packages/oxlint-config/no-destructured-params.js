import readPlaywrightTestExport from './read-playwright-test-export.js';

// Playwright reads the fixture names of a test from the destructure pattern of its callback's
// first parameter, so a whole parameter fails at collection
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
    let testNames = new Set();

    const reportParams = (node) => {
      for (const [index, param] of node.params.entries()) {
        if (isDestructured(param) && !(index === 0 && isPlaywrightCallback(node, testNames))) {
          context.report({ node: param, messageId: 'destructured' });
        }
      }
    };

    return {
      Program(program) {
        testNames = collectTestNames(program, context.physicalFilename);
      },
      FunctionDeclaration: reportParams,
      FunctionExpression: reportParams,
      ArrowFunctionExpression: reportParams,
    };
  },
};

export default noDestructuredParams;

function isDestructured(param) {
  return (
    param.type === 'ObjectPattern' ||
    (param.type === 'AssignmentPattern' && param.left.type === 'ObjectPattern')
  );
}

function isPlaywrightCallback(fn, names) {
  const parent = fn.parent;

  if (parent.type === 'CallExpression' && parent.arguments.includes(fn)) {
    return isTestCall(parent.callee, names);
  }

  return isFixtureValue(fn, names);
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

// `test(...)`, `test.only(...)`, `test.beforeEach(...)` and the other members of the test
function isTestCall(callee, names) {
  if (callee.type === 'Identifier') {
    return names.has(callee.name);
  }

  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    testMembers.has(callee.property.name) &&
    isTestCall(callee.object, names)
  );
}

// a fixture's value in the object passed to `test.extend(...)`, bare or as the first element of
// the `[fixture, options]` tuple
function isFixtureValue(fn, names) {
  const holder = fn.parent;
  const isTuple = holder.type === 'ArrayExpression' && holder.elements[0] === fn;
  const property = isTuple ? holder.parent : holder;

  if (property.type !== 'Property' || property.value !== (isTuple ? holder : fn)) {
    return false;
  }

  const object = property.parent;
  const call = object.parent;

  return (
    object.type === 'ObjectExpression' &&
    call.type === 'CallExpression' &&
    call.arguments.includes(object) &&
    isExtendCall(call, names)
  );
}

// `base.extend(...)` where `base` is a Playwright test, with any further `.extend(...)` chained
function isExtendCall(node, names) {
  if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
    return false;
  }

  const callee = node.callee;

  return (
    !callee.computed &&
    callee.property.name === 'extend' &&
    ((callee.object.type === 'Identifier' && names.has(callee.object.name)) ||
      isExtendCall(callee.object, names))
  );
}

// the local names that stand for Playwright's `test` at the top level of one file: its import
// from @playwright/test, its import from a local module that extends it, and a `const` built by
// `.extend(...)` on either
function collectTestNames(program, filename) {
  const names = new Set();

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      addImportedNames(names, statement, filename);
    }
  }

  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;

    if (declaration?.type === 'VariableDeclaration') {
      addExtendedNames(names, declaration);
    }
  }

  return names;
}

const playwrightSource = '@playwright/test';

function addImportedNames(names, statement, filename) {
  const source = statement.source.value;
  const isPlaywright = source === playwrightSource;
  const isLocal = source.startsWith('./') || source.startsWith('../');

  if (statement.importKind === 'type' || !(isPlaywright || isLocal)) {
    return;
  }

  for (const specifier of statement.specifiers) {
    if (
      specifier.type === 'ImportSpecifier' &&
      specifier.importKind !== 'type' &&
      readImportedName(specifier) === 'test' &&
      (isPlaywright || readPlaywrightTestExport(filename, source))
    ) {
      names.add(specifier.local.name);
    }
  }
}

function readImportedName(specifier) {
  return specifier.imported.type === 'Identifier'
    ? specifier.imported.name
    : specifier.imported.value;
}

function addExtendedNames(names, declaration) {
  for (const declarator of declaration.declarations) {
    if (
      declarator.id.type === 'Identifier' &&
      declarator.init !== null &&
      isExtendCall(declarator.init, names)
    ) {
      names.add(declarator.id.name);
    }
  }
}
