import findStaticKey from './find-static-key.js';
import unwrapTypeWrappers from './unwrap-type-wrappers.js';

const noVoid = {
  meta: {
    type: 'problem',
    messages: {
      void: "`void` hides whether anyone handles the promise's failure. Await the promise where the caller can wait. Where it can't, such as in an event handler, a timer or a constructor, start the work with `background.run('save the draft', () => saveDraft())`. Make one `background` per process, module or component with `createBackgroundWork({ onError: (error, label) => … })` from `@zgeoff/std`: `onError` gets each failure to log, and `await background.stop(timeoutMs)` at shutdown waits for the work. Only when the caller can lose the failure with no effect, or other code already handles it, write `ignoreRejection(promise, 'why the failure does not matter')` from `@zgeoff/std`. When the value is not a promise, drop the `void`, and write `undefined` for `void 0`.",
      voidExpect:
        'Write `await expect(…)…`, never `void expect(…)…`: a test that does not await the assertion can pass when it fails. When the matcher returns no promise, drop the `void`.',
      ignoredExpect:
        'Write `await expect(…)…`, never `ignoreRejection(expect(…)…)`: it drops a failed assertion, so the test passes.',
    },
    schema: [],
  },
  create(context) {
    return {
      "UnaryExpression[operator='void']"(node) {
        const messageId = isExpectChain(node.argument) ? 'voidExpect' : 'void';

        context.report({ node, messageId });
      },
      CallExpression(node) {
        const [promise] = node.arguments;

        if (
          promise !== undefined &&
          findCalleeName(node.callee) === 'ignoreRejection' &&
          isExpectChain(promise)
        ) {
          context.report({ node, messageId: 'ignoredExpect' });
        }
      },
    };
  },
};

export default noVoid;

function isExpectChain(node) {
  let current = unwrapTypeWrappers(node);

  while (current.type === 'MemberExpression' || current.type === 'CallExpression') {
    const inner = current.type === 'MemberExpression' ? current.object : current.callee;

    current = unwrapTypeWrappers(inner);
  }

  return current.type === 'Identifier' && current.name === 'expect';
}

function findCalleeName(callee) {
  const target = unwrapTypeWrappers(callee);

  if (target.type === 'MemberExpression') {
    return findStaticKey(target);
  }

  return target.type === 'Identifier' ? target.name : null;
}
