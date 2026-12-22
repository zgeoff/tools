import { expect, test } from 'bun:test';
import { createLintTree } from './create-lint-tree.ts';
import type { FileTree, RuleSettings } from './create-lint-tree.ts';
import { runESLintMessages } from './run-eslint-messages.ts';
import { runLintMessages } from './run-lint-messages.ts';

function setupTest() {
  return {
    lintBoth: async (files: FileTree, rules: RuleSettings, targets: readonly string[]) => {
      const directory = await createLintTree(files, rules);

      return {
        inProcess: await runESLintMessages(directory, 'zgeoff/no-class', targets),
        oxlint: await runLintMessages(directory, 'zgeoff/no-class', targets),
      };
    },
  };
}

test('it returns what oxlint reports for the files of a folder and a named file', async () => {
  const ctx = setupTest();

  const result = await ctx.lintBoth(
    {
      'src/pots/kettle.ts': '// Pours.\nexport class Kettle {}\n',
      'src/pots/pan.ts': 'export const pan = 1;\n',
      'src/cups/mug.tsx': 'export class Mug {}\n',
      'notes.ts': 'export class Note {}\n',
    },
    { 'zgeoff/no-class': 'error' },
    ['src', 'notes.ts'],
  );

  expect(result.inProcess).toStrictEqual(result.oxlint);
  expect(result.inProcess).toBeArrayOfSize(3);
});
