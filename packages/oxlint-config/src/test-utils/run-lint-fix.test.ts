import { expect, test } from 'bun:test';
import { runLintFix } from './run-lint-fix.ts';

test('it applies a fix that two reports share once, and lints the fixed file', async () => {
  const source =
    "interface Leaf {\n  readonly name: string;\n}\n\nfunction pickLeaf(leaf: Leaf): string {\n  return leaf.name + potName;\n}\n\nexport function brewTea(): string {\n  return pickLeaf({ name: 'oolong' });\n}\n\nconst potName = 'clay';\n";

  const result = await runLintFix(source, 'brew-tea.ts', { 'zgeoff/module-order': 'error' });

  expect(result).toStrictEqual({
    fixed:
      "export function brewTea(): string {\n  return pickLeaf({ name: 'oolong' });\n}\n\ninterface Leaf {\n  readonly name: string;\n}\n\nconst potName = 'clay';\n\nfunction pickLeaf(leaf: Leaf): string {\n  return leaf.name + potName;\n}\n",
    stdout: '',
  });
});

test('it leaves a file with no fix as it is, and prints its reports', async () => {
  const source = 'export class Kettle {}\n';

  const result = await runLintFix(source, 'kettle.ts', { 'zgeoff/no-class': 'error' });

  expect(result).toStrictEqual({
    fixed: source,
    stdout: expect.stringMatching(/^kettle\.ts:1:8: error zgeoff\(no-class\): /u),
  });
});
