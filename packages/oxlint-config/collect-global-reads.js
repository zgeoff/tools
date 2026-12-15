import findPropertyKey from './find-property-key.js';
import findStaticKey from './find-static-key.js';
import isInTypeQuery from './is-in-type-query.js';
import skipTypeWrappers from './skip-type-wrappers.js';

const globalObjects = ['globalThis', 'global', 'self', 'window'];

// Returns each value read of a named global: the bare identifier, or a static member of a global
// object, read or destructured. An assignment is no read, and neither is a read inside a type, such
// as `typeof fetch`, so a port may name the type of the global it takes.
export default function collectGlobalReads(context, program, names) {
  const scope = context.sourceCode.getScope(program);
  const reads = [];

  for (const name of names) {
    for (const reference of collectGlobalReferences(scope, name)) {
      reads.push({ name, node: reference.identifier });
    }
  }

  const pending = globalObjects.flatMap((objectName) => collectGlobalReferences(scope, objectName));
  const seen = new Set(pending);

  while (pending.length > 0) {
    const identifier = skipTypeWrappers(pending.pop().identifier);

    reads.push(...collectMemberReads(identifier, names));

    // a plain alias, such as `const root = globalThis`, is the global object too; an alias reached
    // through a function, a property or a reassignment stays unseen
    for (const reference of collectAliasReferences(context, identifier)) {
      if (!seen.has(reference)) {
        seen.add(reference);
        pending.push(reference);
      }
    }
  }

  return reads;
}

// `env.node` declares some globals, such as `process`, so a read resolves to that variable;
// another global, such as `Bun`, stays unresolved and passes through the global scope
function collectGlobalReferences(scope, name) {
  const declared = scope.set.get(name);
  const declaredReferences = declared?.defs.length === 0 ? declared.references : [];
  const unresolved = scope.through.filter((reference) => reference.identifier.name === name);

  return [...new Set([...declaredReferences, ...unresolved])].filter(
    (reference) =>
      !reference.isTypeReference &&
      !reference.isWriteOnly() &&
      !isInTypeQuery(reference.identifier),
  );
}

function collectMemberReads(object, names) {
  const parent = object.parent;

  if (parent.type === 'MemberExpression' && parent.object === object) {
    const key = findStaticKey(parent);
    const isAssigned =
      parent.parent.type === 'AssignmentExpression' &&
      parent.parent.operator === '=' &&
      parent.parent.left === parent;

    return key !== null && names.includes(key) && !isAssigned ? [{ name: key, node: parent }] : [];
  }

  if (
    parent.type === 'JSXMemberExpression' &&
    parent.object === object &&
    names.includes(parent.property.name)
  ) {
    return [{ name: parent.property.name, node: parent }];
  }

  const pattern = findDestructuringPattern(parent, object);

  if (pattern?.type !== 'ObjectPattern') {
    return [];
  }

  return pattern.properties
    .filter((property) => property.type === 'Property' && names.includes(findPropertyKey(property)))
    .map((property) => ({ name: findPropertyKey(property), node: property }));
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

function collectAliasReferences(context, object) {
  const declarator = object.parent;

  if (
    declarator.type !== 'VariableDeclarator' ||
    declarator.parent.kind !== 'const' ||
    declarator.init !== object ||
    declarator.id.type !== 'Identifier'
  ) {
    return [];
  }

  return context.sourceCode
    .getDeclaredVariables(declarator)
    .flatMap((variable) => variable.references)
    .filter(
      (reference) =>
        reference.identifier !== declarator.id &&
        !reference.isTypeReference &&
        !reference.isWriteOnly() &&
        !isInTypeQuery(reference.identifier),
    );
}
