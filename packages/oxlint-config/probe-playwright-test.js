import findVariable from './find-variable.js';
import getImportedName from './get-imported-name.js';
import probePlaywrightTestExport from './probe-playwright-test-export.js';

// true when the expression is an identifier bound to Playwright's `test`, imported from
// `@playwright/test` or from a relative module that exports a `test` built by Playwright's
// `.extend(...)`; the module is read from disk, and its answer is cached per path
export default function probePlaywrightTest(context, expression) {
  const node = toInnerExpression(expression);

  if (node.type !== 'Identifier') {
    return false;
  }

  const variable = findVariable(context, node);

  return (
    variable !== null &&
    variable.defs.length === 1 &&
    variable.defs[0].type === 'ImportBinding' &&
    probeImportedTest(context, variable.defs[0])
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
    getImportedName(specifier) === 'test' &&
    (source === playwrightSource ||
      (isLocal && probePlaywrightTestExport(context.physicalFilename, source)))
  );
}
