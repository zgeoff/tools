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

  expect(operation?.fields.map((field) => field.name)).toStrictEqual(['one']);
});

test.each([[''], ['query {'], ['nonsense'], ['{ one ? }']])(
  'it returns null for the document "%s"',
  (document) => {
    expect(parseOperation(document, {})).toBeNull();
  },
);
