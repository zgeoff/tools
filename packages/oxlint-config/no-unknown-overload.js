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
      group: statement.id.name,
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
      (signature) => !signature.isImplementation && signature.group === implementation.group,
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

// a static method and an instance method of one name are separate sets
function checkMethods(context, members) {
  const methods = members
    .filter((member) => member.type === 'MethodDefinition')
    .filter((member) => readMethodName(member) !== null)
    .map((member) => ({
      name: readMethodName(member),
      group: `${member.static ? 'static ' : ''}${readMethodName(member)}`,
      returnType: member.value.returnType,
      isImplementation: member.value.body !== null && member.value.body !== undefined,
    }));

  reportLaunders(context, methods);
}

// `pour`, `'pour'` and `['pour']` name one method
function readMethodName(member) {
  if (member.key.type === 'Identifier' && !member.computed) {
    return member.key.name;
  }

  if (member.key.type === 'Literal' && typeof member.key.value === 'string') {
    return member.key.value;
  }

  const isPlainTemplate =
    member.key.type === 'TemplateLiteral' && member.key.expressions.length === 0;

  return member.computed && isPlainTemplate ? member.key.quasis[0].value.cooked : null;
}
