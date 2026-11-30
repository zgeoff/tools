// a statement that calls one of the given storyboard check functions directly
export default function isStoryboardCheckCall(statement, checks) {
  return (
    statement.type === 'ExpressionStatement' &&
    statement.expression.type === 'CallExpression' &&
    statement.expression.callee.type === 'Identifier' &&
    checks.has(statement.expression.callee.name)
  );
}
