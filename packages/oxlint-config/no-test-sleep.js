import { basename, sep } from 'node:path';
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
        'Wait on a condition, never a fixed delay: poll it inside a wait helper named `waitFor…` or `waitUntil…`, or wait on the event that signals it. To test an elapsed time, advance a fake clock (`createFakeClock` and `runClockUntil` from `@zgeoff/testing/clock`). To test that an event never comes, wait on a later event that proves it did not. Where a real process fixes the time and no clock can move it, such as an end-to-end test of a VM, poll its output inside a wait helper. In an `e2e/` test, a delay that sets the rate of a workload or the offset of a seeded fault passes with a `// rate: …` or `// fault: …` comment on the line above its statement.',
      shellSleep:
        'Never run a real `sleep` in the shell text of a test. Make the command print at once and wait on its output with `waitFor`, or make the delay an option of the command and pass a short one. A sleep of 5 seconds or more passes, since a test that kills it holds an idle process.',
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
      Literal(node) {
        if (
          typeof node.value === 'string' &&
          !isTestTitle(node) &&
          hasShellSleep(node.value, true, true)
        ) {
          reportShellSleep(context, node);
        }
      },
      TemplateLiteral(node) {
        if (isTestTitle(node)) {
          return;
        }

        const lastIndex = node.quasis.length - 1;
        const hasSleep = node.quasis.some((quasi, index) =>
          hasShellSleep(quasi.value.cooked ?? quasi.value.raw, index === 0, index === lastIndex),
        );

        if (hasSleep) {
          reportShellSleep(context, node);
        }
      },
    };
  },
};

export default noTestSleep;

function emitSleep(context, node) {
  if (!isInWaitHelper(node) && !isScenarioDelay(context, node)) {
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

const scenarioCommentPattern = /^\s*(?:rate|fault):\s*\S/u;

// The testing skill lets an end-to-end test set a workload's rate or a seeded fault's offset with a
// real delay, named in a comment. A `// rate: …` or `// fault: …` line comment directly above the
// statement that holds the sleep names it.
function isScenarioDelay(context, node) {
  if (!isInE2eFolder(context.physicalFilename)) {
    return false;
  }

  const statement = findStatement(node);

  if (statement === null) {
    return false;
  }

  const statementLine = context.sourceCode.getLoc(statement).start.line;

  return context.sourceCode
    .getAllComments()
    .some(
      (comment) =>
        comment.type === 'Line' &&
        comment.loc.end.line === statementLine - 1 &&
        scenarioCommentPattern.test(comment.value),
    );
}

// An `e2e/` folder, or a package whose folder name ends in `-e2e`, holds end-to-end tests.
function isInE2eFolder(filename) {
  return filename
    .split(sep)
    .slice(0, -1)
    .some((folder) => folder === 'e2e' || folder.endsWith('-e2e'));
}

const statementPattern = /(?:Statement|Declaration)$/u;

// The nearest statement that holds the node, or null when a switch case's test holds it, since that
// expression has no line of its own.
function findStatement(node) {
  for (
    let current = node.parent;
    current !== null && current !== undefined;
    current = current.parent
  ) {
    if (current.type === 'SwitchCase') {
      return null;
    }

    if (statementPattern.test(current.type)) {
      return current;
    }
  }

  return null;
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

const testCallNames = new Set(['test', 'it', 'describe']);

// The first argument of a `test(...)`, `it(...)`, `describe(...)` or `test.each(rows)(...)` call is
// a title: prose, not shell text.
function isTestTitle(node) {
  const call = node.parent;

  if (call?.type !== 'CallExpression' || call.arguments[0] !== node) {
    return false;
  }

  let callee = call.callee;

  while (callee.type === 'MemberExpression' || callee.type === 'CallExpression') {
    callee = callee.type === 'MemberExpression' ? callee.object : callee.callee;
  }

  return callee.type === 'Identifier' && testCallNames.has(callee.name);
}

// A `sleep` command word at the start of the text or after a newline, `;`, `&&` or `||`, with a
// duration such as `1`, `0.3` or `2s`. A sleep of 5 seconds or more passes: a test that kills
// it is holding an idle process, not waiting, and it costs no time.
const shellSleepPattern =
  /(?:^|[\n;&|])[ \t]*sleep[ \t]+(?<amount>\d*\.?\d+)(?<unit>[smhd]?)(?![\w.])/gu;

const secondsPerUnit = new Map([
  ['', 1],
  ['s', 1],
  ['m', 60],
  ['h', 3600],
  ['d', 86_400],
]);
const maxWaitSeconds = 5;

function hasShellSleep(text, isStart, isEnd) {
  const subject = isStart ? text : `x${text}`;

  return [...subject.matchAll(shellSleepPattern)].some((match) => {
    // a duration that ends the text of a quasi continues into the next expression: `sleep 1${0}`
    if (!isEnd && match.index + match[0].length === subject.length) {
      return false;
    }

    const seconds = Number(match.groups.amount) * (secondsPerUnit.get(match.groups.unit) ?? 1);

    return seconds > 0 && seconds < maxWaitSeconds;
  });
}

function reportShellSleep(context, node) {
  if (!isScenarioDelay(context, node)) {
    context.report({ node, messageId: 'shellSleep' });
  }
}
