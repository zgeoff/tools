import getImportedName from './get-imported-name.js';

const checkFunctions = new Map([
  ['@zgeoff/storyboard/checks', new Set(['describeSceneChecks'])],
  ['@zgeoff/storyboard/browser', new Set(['describeFrameChecks'])],
]);

export default function findStoryboardChecks(program) {
  const names = new Set();

  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') {
      continue;
    }

    const functions = checkFunctions.get(statement.source.value);

    for (const specifier of statement.specifiers) {
      if (
        functions !== undefined &&
        specifier.type === 'ImportSpecifier' &&
        specifier.importKind !== 'type' &&
        functions.has(getImportedName(specifier))
      ) {
        names.add(specifier.local.name);
      }
    }
  }

  return names;
}
