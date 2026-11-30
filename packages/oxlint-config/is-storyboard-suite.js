import findStoryboardChecks from './find-storyboard-checks.js';
import isStoryboardCheckCall from './is-storyboard-check-call.js';

const declarationTypes = new Set([
  'ImportDeclaration',
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
]);

// a storyboard suite calls only storyboard's test-registering functions at module level, and
// has no module beside it, because the scenes it checks live in folders of their own
export default function isStoryboardSuite(program) {
  const checks = findStoryboardChecks(program);
  let callCount = 0;

  for (const statement of program.body) {
    if (isStoryboardCheckCall(statement, checks)) {
      callCount += 1;
    } else if (!declarationTypes.has(statement.type)) {
      return false;
    }
  }

  return callCount > 0;
}
