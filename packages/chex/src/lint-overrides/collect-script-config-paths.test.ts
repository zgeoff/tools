import { expect, test } from 'bun:test';
import { collectScriptConfigPaths } from './collect-script-config-paths.ts';
import { parseJSONCTree } from './parse-jsonc-tree.ts';

function setupTest() {
  return {
    collectPaths: (script: string) => {
      const result = parseJSONCTree(JSON.stringify({ scripts: { lint: script } }));

      return result.isValid
        ? collectScriptConfigPaths('packages/kettle/package.json', result.root).map(
            (reference) => reference.path,
          )
        : [];
    },
  };
}

test.each([
  ['-c', 'oxlint -c a.json', ['packages/kettle/a.json']],
  ['-c=', 'oxlint -c=a.json', ['packages/kettle/a.json']],
  ['-c attached', 'oxlint -ca.json', ['packages/kettle/a.json']],
  ['--config', 'oxlint --config a.json', ['packages/kettle/a.json']],
  ['--config=', 'oxlint --config=a.json', ['packages/kettle/a.json']],
  ['a quoted path with a space', "oxlint -c 'my dir/a.json'", ['packages/kettle/my dir/a.json']],
  ['a cd before oxlint', 'cd nested && oxlint -c a.json', ['packages/kettle/nested/a.json']],
  ['an env assignment first', 'CI=1 bunx oxlint -c a.json', ['packages/kettle/a.json']],
  ['an absolute path', 'oxlint -c /abs/a.json', ['/abs/a.json']],
  [
    'two commands',
    'oxlint -c a.json; oxlint -c b.json',
    ['packages/kettle/a.json', 'packages/kettle/b.json'],
  ],
  ['echo of oxlint', 'echo oxlint -c a.json', []],
  ['another program', 'tsc -c a.json', []],
  ['no config flag', 'oxlint .', []],
])('it collects the paths of %s', (_, script, expected) => {
  const ctx = setupTest();

  expect(ctx.collectPaths(script)).toStrictEqual(expected);
});
