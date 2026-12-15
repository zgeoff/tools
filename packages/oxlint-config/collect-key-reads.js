import findPropertyKey from './find-property-key.js';
import findStaticKey from './find-static-key.js';
import skipTypeWrappers from './skip-type-wrappers.js';

// Returns each key read off an object: a static member, or each key of a destructuring pattern. A
// read the rule can't name, such as the object passed on whole, a computed key or a rest element,
// comes back with a null key. An assignment to a member is no read.
export default function collectKeyReads(node) {
  if (node.type === 'Property') {
    const target = node.value.type === 'AssignmentPattern' ? node.value.left : node.value;

    return target.type === 'ObjectPattern' ? collectPatternReads(target) : [{ key: null, node }];
  }

  const object = skipTypeWrappers(node);
  const parent = object.parent;

  if (parent.type === 'MemberExpression' && parent.object === object) {
    return isAssignmentTarget(parent) ? [] : [{ key: findStaticKey(parent), node: parent }];
  }

  if (parent.type === 'JSXMemberExpression' && parent.object === object) {
    return [{ key: parent.property.name, node: parent }];
  }

  const pattern = findDestructuringPattern(parent, object);

  if (pattern?.type !== 'ObjectPattern') {
    return [{ key: null, node: object }];
  }

  return collectPatternReads(pattern);
}

function collectPatternReads(pattern) {
  return pattern.properties.map((property) => ({
    key: property.type === 'Property' ? findPropertyKey(property) : null,
    node: property,
  }));
}

function isAssignmentTarget(member) {
  const parent = member.parent;

  return (
    parent.type === 'AssignmentExpression' && parent.operator === '=' && parent.left === member
  );
}

function findDestructuringPattern(parent, object) {
  if (parent.type === 'VariableDeclarator' && parent.init === object) {
    return parent.id;
  }

  if (
    (parent.type === 'AssignmentExpression' || parent.type === 'AssignmentPattern') &&
    parent.right === object
  ) {
    return parent.left;
  }

  return null;
}
