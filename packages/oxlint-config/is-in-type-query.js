export default function isInTypeQuery(identifier) {
  let node = identifier.parent;

  while (node.type === 'TSQualifiedName' || node.type === 'MemberExpression') {
    node = node.parent;
  }

  return node.type === 'TSTypeQuery';
}
