import { expect, test } from 'bun:test';
import { createLintTree } from './create-lint-tree.ts';
import { runLintMessages } from './run-lint-messages.ts';

test('it returns only the messages of the rule, with their file and line, sorted by file', async () => {
  const directory = await createLintTree(
    {
      'b.ts': '\nswitch (1) {\n  default:\n}\n',
      'a.ts': 'switch (1) {\n  default:\n}\n\nexport class Kettle {}\n',
    },
    { 'zgeoff/no-switch': 'error', 'zgeoff/no-class': 'error' },
  );

  const messages = await runLintMessages(directory, 'zgeoff/no-switch', ['b.ts', 'a.ts']);

  expect(messages).toStrictEqual([
    {
      filename: 'a.ts',
      line: 1,
      message: 'Branch with match(...).exhaustive() from ts-pattern, never switch.',
    },
    {
      filename: 'b.ts',
      line: 2,
      message: 'Branch with match(...).exhaustive() from ts-pattern, never switch.',
    },
  ]);
});

test('it rejects a run in which a plugin rule throws', async () => {
  const directory = await createLintTree(
    {
      '.oxlintrc.json': JSON.stringify({
        jsPlugins: ['./crash-plugin.mjs'],
        rules: { 'crash/boom': 'error' },
      }),
      'crash-plugin.mjs':
        "export default { meta: { name: 'crash' }, rules: { boom: { create() { return { Program() { throw new Error('boom inside the rule'); } }; } } } };\n",
      'a.ts': 'export {};\n',
    },
    {},
  );

  await expect(runLintMessages(directory, 'crash/boom', ['a.ts'])).rejects.toThrow(
    /names no rule.*Error running JS plugin.*boom inside the rule/u,
  );
});
