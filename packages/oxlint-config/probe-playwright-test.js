import findVariable from './find-variable.js';
import probePlaywrightTestExport from './probe-playwright-test-export.js';

// true when the expression is Playwright's `test`: an identifier bound to one, or an `.extend(...)`
// call on one; a relative module is read from disk, and its answer is cached per path
export default function probePlaywrightTest(context, expression) {
  return probeTest(context, expression, new Set());
}

function probeTest(context, expression, visited) {
  const node = toInnerExpression(expression);

  if (node.type === 'Identifier') {
    return probeBinding(context, node, visited);
  }

  return (
    node.type === 'CallExpression' &&
    probeExtend(toInnerExpression(node.callee)) &&
    probeTest(context, toInnerExpression(node.callee).object, visited)
  );
}

const wrapperTypes = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'ParenthesizedExpression',
]);

function toInnerExpression(node) {
  return wrapperTypes.has(node.type) ? toInnerExpression(node.expression) : node;
}

function probeBinding(context, identifier, visited) {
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
    toInnerExpression(definition.node.init).type === 'CallExpression' &&
    probeTest(context, definition.node.init, visited)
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

function probeExtend(callee) {
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'extend'
  );
}
