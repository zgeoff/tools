import collectGlobalReads from './collect-global-reads.js';
import getImportedName from './get-imported-name.js';

const moduleSources = new Set(['node:module', 'module']);

const noRequire = {
  meta: {
    type: 'problem',
    messages: {
      createRequire:
        'Use `import`, never `createRequire`: a require function loads modules that the import rules cannot see.',
      require:
        'Use `import`, never `require`: a require function loads modules that the import rules cannot see.',
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.importKind === 'type' || !moduleSources.has(node.source.value)) {
          return;
        }

        for (const variable of context.sourceCode.getDeclaredVariables(node)) {
          emitCreateRequireReads(context, variable);
        }
      },
      'Program:exit'(program) {
        for (const read of collectGlobalReads(context, program, ['require'])) {
          context.report({ node: read.node, messageId: 'require' });
        }
      },
    };
  },
};

export default noRequire;

function emitCreateRequireReads(context, variable) {
  const [definition] = variable.defs;

  if (definition.node.type === 'ImportSpecifier') {
    if (
      definition.node.importKind !== 'type' &&
      getImportedName(definition.node) === 'createRequire'
    ) {
      context.report({ node: definition.node, messageId: 'createRequire' });
    }

    return;
  }

  // a default import of node:module is the same object as its namespace
  for (const reference of variable.references) {
    const node = findCreateRequireRead(reference.identifier);

    if (node !== null) {
      context.report({ node, messageId: 'createRequire' });
    }
  }
}

function findCreateRequireRead(object) {
  const parent = object.parent;

  if (parent.type === 'MemberExpression' && parent.object === object) {
    return isCreateRequireKey(parent.property, parent.computed) ? parent : null;
  }

  const pattern = findDestructuringPattern(parent, object);

  if (pattern?.type !== 'ObjectPattern') {
    return null;
  }

  return (
    pattern.properties.find(
      (property) =>
        property.type === 'Property' && isCreateRequireKey(property.key, property.computed),
    ) ?? null
  );
}

function isCreateRequireKey(key, isComputed) {
  return (
    (key.type === 'Literal' && key.value === 'createRequire') ||
    (!isComputed && key.type === 'Identifier' && key.name === 'createRequire')
  );
}

function findDestructuringPattern(parent, object) {
  if (parent.type === 'VariableDeclarator' && parent.init === object) {
    return parent.id;
  }

  if (parent.type === 'AssignmentExpression' && parent.right === object) {
    return parent.left;
  }

  return null;
}
