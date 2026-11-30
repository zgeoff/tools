import { basename } from 'node:path';
import bannedTestCalls from './banned-test-calls.js';
import findBunTestName from './find-bun-test-name.js';
import findChainRoot from './find-chain-root.js';
import findStoryboardChecks from './find-storyboard-checks.js';
import getImportedName from './get-imported-name.js';
import isBunTestFile from './is-bun-test-file.js';
import isStoryboardCheckCall from './is-storyboard-check-call.js';
import probePlaywrightTest from './probe-playwright-test.js';

const testFilePattern = /\.test\.tsx?$/u;

const allowedStatementTypes = new Set([
  'ImportDeclaration',
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
]);

const setupTestOnly = {
  meta: {
    type: 'problem',
    messages: {
      declaration:
        'Remove the module-level `{{name}}`: a test file declares one function, `setupTest()`, and nothing else. Inline it where it is used, swap it for a registered matcher, or move it to the shared test utils with tests of its own. A module-level `const` stays only as a skip gate that `skipIf(...)` arguments alone read.',
      statement:
        'Move this statement into a test or `setupTest()`: at module level a test file holds only imports, types, `setupTest()` and `test` calls.',
      modifier:
        '`test.{{modifier}}` is banned: use `test.skipIf(<condition>)` for a skip. Committed `skip`, `todo`, `only` and `failing` tests are not allowed.',
      concurrent: '`test.concurrent` is banned: tests that use `onTestFinished` run in order.',
      branch:
        'Move the case this {{branch}} picks into the test that needs it: the testing skill gives `setupTest()` no `if` and no ternary, because a branch there picks a scenario, and the scenario belongs in the test. Keep `setupTest()` to the wiring that every test shares.',
    },
    schema: [],
  },
  create(context) {
    if (!testFilePattern.test(basename(context.physicalFilename))) {
      return {};
    }

    return {
      IfStatement(node) {
        // an `else if` belongs to the chain that its first `if` reports
        if (node.parent.type === 'IfStatement' && node.parent.alternate === node) {
          return;
        }

        reportSetupTestBranch(context, node, '`if`');
      },
      ConditionalExpression(node) {
        if (isOptionalSpread(node)) {
          return;
        }

        reportSetupTestBranch(context, node, 'ternary');
      },
      Program(program) {
        const testNames = collectTestNames(context, program);
        const foreignCalls = probeForeignCallNames(context, program);
        const isBunTest = isBunTestFile(program);
        const constants = [];
        let hasSetupTest = false;

        for (const statement of program.body) {
          if (
            allowedStatementTypes.has(statement.type) ||
            isTestCall(statement, testNames) ||
            isForeignTestCall(statement, foreignCalls) ||
            (isBunTest && isShapeCall(context, statement))
          ) {
            continue;
          }

          if (
            statement.type === 'FunctionDeclaration' &&
            statement.id?.name === 'setupTest' &&
            !hasSetupTest
          ) {
            hasSetupTest = true;

            continue;
          }

          if (statement.type === 'VariableDeclaration' && statement.kind === 'const') {
            constants.push(...statement.declarations);

            continue;
          }

          const modifier = findBannedModifier(statement, testNames);

          if (modifier === null) {
            emitReport(context, statement);
          } else {
            const messageId = modifier === 'concurrent' ? 'concurrent' : 'modifier';

            context.report({ node: statement, messageId, data: { modifier } });
          }
        }

        const gates = collectSkipGates(context, constants, testNames);
        const declarations = new Set(constants.map((declarator) => declarator.parent));

        for (const declaration of declarations) {
          const leaks = declaration.declarations.filter((declarator) => !gates.has(declarator));

          if (leaks.length > 0) {
            emitReport(context, declaration, leaks);
          }
        }
      },
    };
  },
};

// a branch in a function nested in setupTest, such as a stub callback, runs only when the
// unit calls it, so only setupTest's own body counts
function reportSetupTestBranch(context, node, branch) {
  let current = node.parent;

  while (isOutsideFunction(current)) {
    current = current.parent;
  }

  if (
    current?.type === 'FunctionDeclaration' &&
    current.id?.name === 'setupTest' &&
    current.parent.type === 'Program'
  ) {
    context.report({ node, messageId: 'branch', data: { branch } });
  }
}

const functionTypes = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

function isOutsideFunction(node) {
  return node !== null && node !== undefined && !functionTypes.has(node.type);
}

// `...(cond ? {} : { lid })` adds an optional property under exactOptionalPropertyTypes, which
// is wiring like `??`
function isOptionalSpread(node) {
  return (
    node.parent.type === 'SpreadElement' &&
    node.parent.parent.type === 'ObjectExpression' &&
    (isEmptyObject(node.consequent) || isEmptyObject(node.alternate))
  );
}

function isEmptyObject(node) {
  return node.type === 'ObjectExpression' && node.properties.length === 0;
}

const testModules = new Set(['bun:test', 'claude-code/testing']);

function collectTestNames(context, program) {
  const names = program.body
    .filter(
      (statement) =>
        statement.type === 'ImportDeclaration' &&
        testModules.has(statement.source.value) &&
        statement.importKind !== 'type',
    )
    .flatMap((statement) => statement.specifiers)
    .filter(
      (specifier) =>
        specifier.type === 'ImportSpecifier' &&
        specifier.importKind !== 'type' &&
        getImportedName(specifier) === 'test',
    )
    .map((specifier) => specifier.local.name);

  if (names.length === 0 && !hasModuleBinding(context, program, 'test')) {
    return new Set(['test']);
  }

  return new Set(names);
}

// ESM puts module-level bindings in a module scope nested under the global one
function hasModuleBinding(context, program, name) {
  const scope = context.sourceCode.getScope(program);
  const scopes = [scope, ...scope.childScopes.filter((child) => child.type === 'module')];

  return scopes.some((candidate) => (candidate.set.get(name)?.defs.length ?? 0) > 0);
}

// the names of Playwright's `test`, which takes any modifier, such as `test.use` or
// `test.describe.configure`, and of storyboard's `describeSceneChecks` and `describeFrameChecks`, which register tests
function probeForeignCallNames(context, program) {
  const specifiers = program.body
    .filter(
      (statement) => statement.type === 'ImportDeclaration' && statement.importKind !== 'type',
    )
    .flatMap((statement) => statement.specifiers)
    .filter((specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind !== 'type');

  return {
    playwright: new Set(
      specifiers
        .filter(
          (specifier) =>
            getImportedName(specifier) === 'test' && probePlaywrightTest(context, specifier.local),
        )
        .map((specifier) => specifier.local.name),
    ),
    storyboard: findStoryboardChecks(program),
  };
}

function isTestCall(statement, testNames) {
  return (
    statement.type === 'ExpressionStatement' &&
    statement.expression.type === 'CallExpression' &&
    isTestRunner(statement.expression.callee, testNames)
  );
}

const testModifiers = new Set(['each', 'skipIf', 'if']);

function isTestRunner(node, testNames) {
  let current = node;

  while (current.type !== 'Identifier') {
    if (current.type === 'CallExpression') {
      current = current.callee;
    } else if (
      current.type === 'MemberExpression' &&
      !current.computed &&
      testModifiers.has(current.property.name)
    ) {
      current = current.object;
    } else {
      return false;
    }
  }

  return testNames.has(current.name);
}

const playwrightModifiers = new Set([
  'use',
  'describe',
  'configure',
  'serial',
  'parallel',
  'beforeEach',
  'afterEach',
  'beforeAll',
  'afterAll',
  'setTimeout',
  'slow',
  'fail',
  'fixme',
]);

function isForeignTestCall(statement, foreignCalls) {
  if (statement.type !== 'ExpressionStatement' || statement.expression.type !== 'CallExpression') {
    return false;
  }

  let current = statement.expression.callee;
  let isDirect = true;

  while (current.type === 'MemberExpression') {
    if (
      current.computed ||
      !(playwrightModifiers.has(current.property.name) || isFileSkip(current, statement))
    ) {
      return false;
    }

    isDirect = false;
    current = current.object;
  }

  if (current.type !== 'Identifier') {
    return false;
  }

  if (foreignCalls.playwright.has(current.name)) {
    return true;
  }

  return isDirect && isStoryboardCheckCall(statement, foreignCalls.storyboard);
}

// Playwright skips a whole file with `test.skip((fixtures) => condition, reason)`: a function as
// the first argument marks that form, and `test.skip('title', body)` stays a banned skip
function isFileSkip(member, statement) {
  const [first] = statement.expression.arguments;

  return (
    member === statement.expression.callee &&
    member.property.name === 'skip' &&
    functionTypes.has(first?.type)
  );
}

// zgeoff/test-shape reports these calls in a bun:test file with advice of its own
function isShapeCall(context, statement) {
  if (statement.type !== 'ExpressionStatement' || statement.expression.type !== 'CallExpression') {
    return false;
  }

  const root = findChainRoot(statement.expression.callee, true);

  return root !== null && bannedTestCalls.has(findBunTestName(context, root));
}

const bannedModifiers = new Set(['concurrent', 'skip', 'todo', 'only', 'failing']);

function findBannedModifier(statement, testNames) {
  if (statement.type !== 'ExpressionStatement' || statement.expression.type !== 'CallExpression') {
    return null;
  }

  const modifiers = [];
  let current = statement.expression.callee;

  while (current.type === 'CallExpression' || current.type === 'MemberExpression') {
    if (current.type === 'CallExpression') {
      current = current.callee;
    } else {
      if (!current.computed) {
        modifiers.push(current.property.name);
      }

      current = current.object;
    }
  }

  if (current.type !== 'Identifier' || !testNames.has(current.name)) {
    return null;
  }

  return modifiers.includes('concurrent')
    ? 'concurrent'
    : (modifiers.find((modifier) => bannedModifiers.has(modifier)) ?? null);
}

function emitReport(context, statement, declarators) {
  const name = findDeclaredName(context, statement, declarators);

  if (name === undefined) {
    context.report({ node: statement, messageId: 'statement' });

    return;
  }

  context.report({ node: statement, messageId: 'declaration', data: { name } });
}

function findDeclaredName(context, statement, declarators) {
  if (statement.type === 'VariableDeclaration') {
    return (declarators ?? statement.declarations)
      .flatMap((declarator) => context.sourceCode.getDeclaredVariables(declarator))
      .map((variable) => variable.name)
      .join('`, `');
  }

  return statement.id?.name;
}

function collectSkipGates(context, constants, testNames) {
  const gates = new Set();
  let changed = true;

  while (changed) {
    changed = false;

    for (const declarator of constants) {
      if (!gates.has(declarator) && isSkipGate(context, declarator, gates, testNames)) {
        gates.add(declarator);
        changed = true;
      }
    }
  }

  return gates;
}

function isSkipGate(context, declarator, gates, testNames) {
  const variables = context.sourceCode.getDeclaredVariables(declarator);

  return (
    variables.length > 0 &&
    variables.every((variable) => {
      const reads = variable.references.filter(
        (reference) => !reference.init && reference.isRead(),
      );

      return (
        reads.length > 0 &&
        reads.every(
          (reference) =>
            isInSkipIfArgument(reference.identifier, testNames) ||
            isInGateInit(reference.identifier, gates),
        )
      );
    })
  );
}

// bun test reads a `skipIf` gate as it collects tests, so a read inside a
// function, which runs later, does not count
function isInSkipIfArgument(identifier, testNames) {
  let child = identifier;
  let isSkipIfArgument = false;

  for (let node = identifier.parent; node !== null && node !== undefined; node = node.parent) {
    if (functionTypes.has(node.type)) {
      return false;
    }

    if (
      node.type === 'CallExpression' &&
      node.arguments.includes(child) &&
      node.callee.type === 'MemberExpression' &&
      !node.callee.computed &&
      node.callee.property.name === 'skipIf' &&
      isTestRunner(node.callee.object, testNames)
    ) {
      isSkipIfArgument = true;
    }

    child = node;
  }

  return isSkipIfArgument;
}

function isInGateInit(identifier, gates) {
  let child = identifier;

  for (let node = identifier.parent; isOutsideFunction(node); node = node.parent) {
    if (node.type === 'VariableDeclarator') {
      return node.init === child && gates.has(node);
    }

    child = node;
  }

  return false;
}

export default setupTestOnly;
