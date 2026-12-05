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

  for (const objectName of globalObjects) {
    for (const reference of collectGlobalReferences(scope, objectName)) {
      reads.push(...collectMemberReads(skipTypeWrappers(reference.identifier), names));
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
