import { expect, test } from 'bun:test';
import { createLintTree } from './create-lint-tree.ts';
import { runOxlintReports } from './run-oxlint-reports.ts';

test('it maps each source file to its sorted reports with their severity, and a clean file to none', async () => {
  const directory = await createLintTree(
    {
      'src/kettle.ts': '/** Boils. */\nexport class Kettle {}\n',
      'src/cups.ts': 'export const cups = 2;\n',
      'mug.ts': '// oxlint-disable-next-line zgeoff/no-class\nexport const mug = 1;\n',
      'notes.md': '# Tea\n',
    },
    { 'zgeoff/no-class': 'error', 'zgeoff/no-jsdoc': 'warn' },
  );

  const reports = await runOxlintReports(directory, [
    '-c',
    '.oxlintrc.json',
    '--report-unused-disable-directives-severity',
    'error',
  ]);

  expect(reports).toStrictEqual({
    'mug.ts': [expect.stringMatching(/^error Unused oxlint-disable directive/u)],
    'src/cups.ts': [],
    'src/kettle.ts': [
      expect.stringMatching(/^error zgeoff\(no-class\): Build this with a factory function/u),
      expect.stringMatching(/^warning zgeoff\(no-jsdoc\): /u),
    ],
  });
});

test('it throws when oxlint skips a file, which would read as a clean one', async () => {
  const directory = await createLintTree(
    {
      '.oxlintrc.json': JSON.stringify({ ignorePatterns: ['mug.ts'] }),
      'kettle.ts': 'export const kettle = 1;\n',
      'mug.ts': 'export const mug = 1;\n',
    },
    {},
  );

  await expect(runOxlintReports(directory, ['-c', '.oxlintrc.json'])).rejects.toThrow(
    'oxlint linted 1 of 2 files: kettle.ts, mug.ts',
  );
});

test('it throws what oxlint printed when oxlint cannot start', async () => {
  const directory = await createLintTree({ 'kettle.ts': '' }, {});

  await expect(runOxlintReports(directory, ['-c', 'missing.json'])).rejects.toThrow(
    /^oxlint printed no JSON: Failed to parse oxlint configuration file/u,
  );
});
