import findStaticKey from './find-static-key.js';
import isTestPath from './is-test-path.js';
import resolveRepoPath from './resolve-repo-path.js';

const noThenRejectionHandler = {
  meta: {
    type: 'problem',
    messages: {
      test: 'Assert the rejection with `await expect(promise).rejects…`, never a second argument to `.then`.',
      source:
        'Turn the failure into a value with `toSettledResult` from `@zgeoff/std` and branch on its `status`, never a second argument to `.then`. `.catch()` is the wrong fix: it also catches a throw in the success handler.',
    },
    schema: [],
  },
  create(context) {
    const messageId = isTestPath(resolveRepoPath(context.filename, context.cwd))
      ? 'test'
      : 'source';

    return {
      CallExpression(node) {
        const callee = unwrapTypeWrappers(node.callee);

        if (isThenWithTwoHandlers(callee, node.arguments)) {
          context.report({ node: callee.property, messageId });
        }
      },
    };
  },
};

export default noThenRejectionHandler;

const typeWrappers = new Set([
  'ChainExpression',
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

function unwrapTypeWrappers(node) {
  let current = node;

  while (typeWrappers.has(current.type)) {
    current = current.expression;
  }

  return current;
}

// `(job.then satisfies typeof job.then)(a, b)` calls `then` like `job.then(a, b)` does, and a spread
// can supply the second argument, so either form counts
function isThenWithTwoHandlers(callee, args) {
  return (
    callee.type === 'MemberExpression' &&
    findStaticKey(callee) === 'then' &&
    countArguments(args) >= 2
  );
}

// a spread of an array literal adds its elements; any other spread may supply any number
function countArguments(args) {
  let count = 0;

  for (const argument of args) {
    if (argument.type !== 'SpreadElement') {
      count += 1;
      continue;
    }

    const spread = unwrapTypeWrappers(argument.argument);

    if (spread.type !== 'ArrayExpression') {
      return Number.POSITIVE_INFINITY;
    }

    count += countArguments(spread.elements.filter((element) => element !== null));
  }

  return count;
}
