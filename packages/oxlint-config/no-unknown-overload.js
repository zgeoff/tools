const noUnknownOverload = {
  meta: {
    type: 'problem',
    messages: {
      launders:
        'The implementation of `{{name}}` returns `{{type}}`, so its overloads can state any return type and the body never proves it. Write one honestly typed signature, or call a `@zgeoff/std` helper that holds the type assertion.',
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        checkStatements(context, node.body);
      },
      TSModuleBlock(node) {
        checkStatements(context, node.body);
      },
      BlockStatement(node) {
        checkStatements(context, node.body);
      },
      ClassBody(node) {
        checkMethods(context, node.body);
      },
    };
  },
};

export default noUnknownOverload;

// each statement holds a function, or an export that wraps one
function checkStatements(context, statements) {
  const functions = statements
    .map((statement) => unwrapExport(statement))
    .filter(
      (statement) =>
        (statement.type === 'FunctionDeclaration' || statement.type === 'TSDeclareFunction') &&
        statement.id !== null &&
        statement.id !== undefined,
    )
    .map((statement) => ({
      name: statement.id.name,
      returnType: statement.returnType,
      isImplementation: statement.type === 'FunctionDeclaration' && statement.body !== null,
    }));

  reportLaunders(context, functions);
}

function unwrapExport(statement) {
  const isExport =
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration';

  return isExport && statement.declaration ? statement.declaration : statement;
}

const looseKeywords = new Map([
  ['TSUnknownKeyword', 'unknown'],
  ['TSAnyKeyword', 'any'],
]);

function reportLaunders(context, signatures) {
  for (const implementation of signatures.filter((signature) => signature.isImplementation)) {
    const type = looseKeywords.get(implementation.returnType?.typeAnnotation?.type);

    const overloads = signatures.filter(
      (signature) => !signature.isImplementation && signature.name === implementation.name,
    );

    if (type !== undefined && overloads.some((overload) => hasOtherReturnType(overload))) {
      context.report({
        node: implementation.returnType,
        messageId: 'launders',
        data: { name: implementation.name, type },
      });
    }
  }
}

function hasOtherReturnType(overload) {
  const annotation = overload.returnType?.typeAnnotation;

  return annotation !== undefined && !looseKeywords.has(annotation.type);
}
function checkMethods(context, members) {
  const methods = members
    .filter((member) => member.type === 'MethodDefinition' && !member.computed)
    .filter((member) => member.key.type === 'Identifier')
    .map((member) => ({
      name: member.key.name,
      returnType: member.value.returnType,
      isImplementation: member.value.body !== null && member.value.body !== undefined,
    }));

  reportLaunders(context, methods);
}
