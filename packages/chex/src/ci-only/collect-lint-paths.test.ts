import { expect, test } from 'bun:test';
import { collectLintPaths } from './collect-lint-paths.ts';

test.each([
  { args: [], expected: [] },
  { args: ['src/a.ts', 'src'], expected: ['src/a.ts', 'src'] },
  { args: ['--fix', 'a.ts', '--quiet', 'b.ts'], expected: ['a.ts', 'b.ts'] },
  { args: ['--threads=2', 'a.ts'], expected: ['a.ts'] },
  { args: ['--config', 'lint config.json'], expected: [] },
  { args: ['-c', 'oxlint.json', 'a.ts'], expected: ['a.ts'] },
  { args: ['--react-plugin', 'a.ts'], expected: ['a.ts'] },
  { args: ['--', '-a.ts'], expected: ['-a.ts'] },
])('it collects $expected from $args', (row) => {
  expect(collectLintPaths(row.args)).toStrictEqual([...row.expected]);
});
