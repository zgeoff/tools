import { expect, test } from 'bun:test';
import { parseOperation } from './parse-operation.ts';

test('it reads aliases, literals, variables, directives and fragments', () => {
  const operation = parseOperation(
    `# a comment
    query Read($count: Int = 1) @cached {
      mine: repository(owner: "a\\"b", flags: [true, false, null, OPEN, -2.5], input: { count: $count }) {
        ...Parts @include(if: true)
        ... on Repository { id }
      }
    }
    fragment Parts on Repository { name }`,
    { count: 4 },
  );

  expect(operation).toStrictEqual({
    type: 'query',
    fields: [
      {
        name: 'repository',
        key: 'mine',
        args: { owner: 'a"b', flags: [true, false, null, 'OPEN', -2.5], input: { count: 4 } },
        fields: [
          { name: 'name', key: 'name', args: {}, fields: [] },
          { name: 'id', key: 'id', args: {}, fields: [] },
        ],
      },
    ],
  });
});

test('it picks the operation that the request names', () => {
  const operation = parseOperation('query Read { one } mutation Write { two }', {}, 'Write');

  expect(operation).toMatchObject({ type: 'mutation', fields: [{ name: 'two' }] });
});

test('it reads a fragment that spreads itself once', () => {
  const operation = parseOperation('{ ...Loop } fragment Loop on Query { one ...Loop }', {});

  expect(operation).toMatchObject({ fields: [{ name: 'one' }] });
});

test.each([[''], ['query {'], ['nonsense'], ['{ one ? }']])(
  'it returns null for the document "%s"',
  (document) => {
    expect(parseOperation(document, {})).toBeNull();
  },
);

test.each([
  ['query Read { one }', 'Missing', 'No operation named "Missing"'],
  ['query Read { one } query Again { two }', undefined, 'An operation name is required'],
])('it refuses "%s" run as %s', (document, operationName, refusal) => {
  expect(parseOperation(document, {}, operationName)).toStrictEqual({ refusal });
});

test('it takes the default of a variable the request leaves out, in fragments too', () => {
  const operation = parseOperation(
    `fragment Parts on Query { two(name: $name) }
    query Read($owner: String = "acme", $name: [String!]! = ["kiln"], $count: Int = 1) {
      one(owner: $owner, count: $count)
      ...Parts
    }`,
    { count: 4 },
  );

  expect(operation).toMatchObject({
    fields: [{ args: { owner: 'acme', count: 4 } }, { args: { name: ['kiln'] } }],
  });
});

test.each([
  ['one @skip(if: true) two', ['two']],
  ['one @include(if: false) two', ['two']],
  ['one @skip(if: false) @include(if: true)', ['one']],
  ['...Parts @skip(if: true) two', ['two']],
  ['... on Query @include(if: false) { one } two', ['two']],
  ['... @skip(if: true) { one } two', ['two']],
])('it selects what the directives of "{ %s }" leave in', (selections, names) => {
  const operation = parseOperation(`{ ${selections} } fragment Parts on Query { one }`, {});

  expect(operation).toMatchObject({ fields: names.map((name) => ({ name })) });
});
