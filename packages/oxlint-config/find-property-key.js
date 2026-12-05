export default function findPropertyKey(property) {
  if (property.key.type === 'Literal') {
    return String(property.key.value);
  }

  if (property.key.type === 'TemplateLiteral' && property.key.expressions.length === 0) {
    return property.key.quasis[0].value.cooked;
  }

  return property.computed ? null : property.key.name;
}
