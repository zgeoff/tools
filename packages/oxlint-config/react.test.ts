import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import { runOxlintReports } from './src/test-utils/run-oxlint-reports.ts';

test.each([
  [
    'reports every file through the react plugin without the overlay',
    { extends: [join(import.meta.dir, 'oxlintrc.json')], plugins: ['react'] },
    {
      'panel.tsx': [expect.stringContaining('error react(react-in-jsx-scope)')],
      'spread.tsx': [
        expect.stringContaining('error react(jsx-props-no-spreading)'),
        expect.stringContaining('error react(react-in-jsx-scope)'),
      ],
      'nested.tsx': [
        expect.stringContaining('error react(jsx-max-depth)'),
        expect.stringContaining('error react(react-in-jsx-scope)'),
        expect.stringContaining('error react(react-in-jsx-scope)'),
        expect.stringContaining('error react(react-in-jsx-scope)'),
        expect.stringContaining('error react(react-in-jsx-scope)'),
      ],
      'list.tsx': [
        expect.stringContaining('error react(jsx-key)'),
        expect.stringContaining('error react(react-in-jsx-scope)'),
      ],
    },
  ],
  [
    'reports only a missing key with the overlay, which turns three react rules off',
    { extends: [join(import.meta.dir, 'oxlintrc.json'), join(import.meta.dir, 'react.json')] },
    {
      'panel.tsx': [],
      'spread.tsx': [],
      'nested.tsx': [],
      'list.tsx': [expect.stringContaining('error react(jsx-key)')],
    },
  ],
])('it %s', async (_, config, expected) => {
  const directory = await createLintTree(
    {
      '.oxlintrc.json': JSON.stringify(config),
      'panel.tsx': 'export function Panel() {\n  return <div />;\n}\n',
      'spread.tsx':
        'export function Spread(props: Readonly<Record<string, string>>) {\n  return <div {...props} />;\n}\n',
      'nested.tsx':
        'export function Nested() {\n  return (\n    <div>\n      <div>\n        <div>\n          <span />\n        </div>\n      </div>\n    </div>\n  );\n}\n',
      'list.tsx':
        "export function List() {\n  return ['tea', 'milk'].map((name) => <span>{name}</span>);\n}\n",
    },
    {},
  );

  const reports = await runOxlintReports(directory, ['-c', '.oxlintrc.json']);

  expect(reports).toStrictEqual(expected);
});
