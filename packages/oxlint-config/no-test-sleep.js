import { basename } from 'node:path';
import findFunctionName from './find-function-name.js';
import getImportedName from './get-imported-name.js';

const testFilePattern = /\.test\.tsx?$/u;

const sleepExports = new Map([
  ['node:timers/promises', new Set(['setTimeout'])],
  ['timers/promises', new Set(['setTimeout'])],
  ['bun', new Set(['sleep', 'sleepSync'])],
]);

const noTestSleep = {
  meta: {
    type: 'problem',
    messages: {
      sleep:
        'Wait on a condition, never a fixed delay: poll it inside a wait helper named `waitFor…` or `waitUntil…`, or wait on the event that signals it. To test an elapsed time, advance a fake clock (`createFakeClock` and `runClockUntil` from `@zgeoff/testing/clock`). To test that an event never comes, wait on a later event that proves it did not. Where a real process fixes the time and no clock can move it, such as an end-to-end test of a VM, add a file override of this rule to the repo `.oxlintrc.json`, with a comment that gives the reason.',
    },
    schema: [],
  },
  create(context) {
    if (!testFilePattern.test(basename(context.physicalFilename))) {
      return {};
    }

    return {
      "MemberExpression[computed=false][object.name='Bun'][property.name=/^sleep(Sync)?$/]"(node) {
        emitSleep(context, node);
      },
      ImportDeclaration(node) {
        const names = sleepExports.get(node.source.value);

        if (names !== undefined) {
          for (const variable of context.sourceCode.getDeclaredVariables(node)) {
            emitSleepReads(context, variable, names);
          }
        }
      },
      CallExpression(node) {
        if (isWrappedTimeout(node)) {
          emitSleep(context, node);
        }
      },
    };
  },
};

export default noTestSleep;

function emitSleep(context, node) {
  if (!isInWaitHelper(node)) {
    context.report({ node, messageId: 'sleep' });
  }
}

const waitHelperPattern = /^wait(?:For|Until)(?![a-z])/u;

const functionTypes = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

function isInWaitHelper(node) {
  for (
    let current = node.parent;
    current !== null && current !== undefined;
    current = current.parent
  ) {
    if (
      functionTypes.has(current.type) &&
      waitHelperPattern.test(findFunctionName(current)?.name ?? '')
    ) {
      return true;
    }
  }

  return false;
}

function emitSleepReads(context, variable, names) {
  const [definition] = variable.defs;

  // a default import of these modules is the same object as their namespace
  const isNamespace = definition.node.type !== 'ImportSpecifier';

  if (!isNamespace && !names.has(getImportedName(definition.node))) {
    return;
  }

  for (const reference of variable.references) {
    const node = isNamespace ? reference.identifier.parent : reference.identifier;

    if (
      !isNamespace ||
      (node.type === 'MemberExpression' && !node.computed && names.has(node.property.name))
    ) {
      emitSleep(context, node);
    }
  }
}

function isWrappedTimeout(call) {
  const callee = call.callee;
  const isTimeout =
    (callee.type === 'Identifier' && callee.name === 'setTimeout') ||
    (callee.type === 'MemberExpression' &&
      !callee.computed &&
      callee.object.type === 'Identifier' &&
      callee.object.name === 'globalThis' &&
      callee.property.name === 'setTimeout');

  if (!isTimeout) {
    return false;
  }

  let child = call;

  for (let node = call.parent; node !== null && node !== undefined; node = node.parent) {
    if (
      node.type === 'NewExpression' &&
      node.callee.type === 'Identifier' &&
      node.callee.name === 'Promise'
    ) {
      return node.arguments.includes(child);
    }

    child = node;
  }

  return false;
}
