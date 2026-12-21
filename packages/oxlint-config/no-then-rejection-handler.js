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
        if (isThenWithTwoHandlers(node)) {
          context.report({ node: node.callee.property, messageId });
        }
      },
    };
  },
};

export default noThenRejectionHandler;

function isThenWithTwoHandlers(call) {
  const callee = call.callee;

  return (
    callee.type === 'MemberExpression' &&
    findPropertyName(callee) === 'then' &&
    call.arguments.length >= 2
  );
}

function findPropertyName(member) {
  const property = member.property;

  if (!member.computed) {
    return property.name;
  }

  if (property.type === 'Literal') {
    return property.value;
  }

  if (property.type === 'TemplateLiteral' && property.expressions.length === 0) {
    return property.quasis[0].value.cooked;
  }

  return null;
}
