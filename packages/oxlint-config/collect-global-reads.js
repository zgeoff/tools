import findStaticKey from './find-static-key.js';

const globalObjects = ['globalThis', 'self', 'window'];

// Returns each expression that reads one of the named globals as a value: the bare identifier, or
// a static member of `globalThis`, `self` or `window`, such as `globalThis.fetch`. A read inside a
// type, such as `typeof fetch`, is no read, so a port may name the type of the global it takes.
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
      const member = reference.identifier.parent;

      if (member.type !== 'MemberExpression' || member.object !== reference.identifier) {
        continue;
      }

      const key = findStaticKey(member);

      if (key !== null && names.includes(key)) {
        reads.push({ name: key, node: member });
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
    (reference) => !reference.isTypeReference && !isInTypeQuery(reference.identifier),
  );
}

function isInTypeQuery(identifier) {
  let node = identifier.parent;

  while (node.type === 'TSQualifiedName' || node.type === 'MemberExpression') {
    node = node.parent;
  }

  return node.type === 'TSTypeQuery';
}
