import { expect, test } from 'bun:test';
import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { buildTimeoutSource } from './src/test-utils/build-timeout-source.ts';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import { runESLintLinter } from './src/test-utils/run-eslint-linter.ts';
import { runLintIn } from './src/test-utils/run-lint-in.ts';
import { runLintMessages } from './src/test-utils/run-lint-messages.ts';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

test('it flags a test file with no module beside it', async () => {
  const result = await runLintTree(
    {
      'src/parse-entry.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'src/other.ts': '',
    },
    'src/parse-entry.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('test-beside-module');
  expect(result.stdout).toInclude('parse-entry.<ext>');
});

test.each([
  [
    'storyboard.test.ts',
    "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\n\ndescribeSceneChecks(import.meta.dir);\n",
  ],
  [
    'storyboard.browser.test.ts',
    "import { describeFrameChecks } from '@zgeoff/storyboard/browser';\n\ndescribeFrameChecks(import.meta.dir);\n",
  ],
  [
    'storyboard.test.ts',
    "import { describeFrameChecks as checkFrames } from '@zgeoff/storyboard/browser';\nimport type { Scene } from './scene.ts';\n\ncheckFrames(import.meta.dir);\n",
  ],
])('it accepts the storyboard suite %s with no module beside it', async (name, source) => {
  const result = await runLintTree(
    { [`scripts/storyboard/${name}`]: source },
    `scripts/storyboard/${name}`,
    {
      'zgeoff/test-beside-module': 'error',
    },
  );

  expect(result.exitCode).toBe(0);
});

test.each([
  [
    'a call of another function',
    "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\n\ndescribeSceneChecks(import.meta.dir);\nsetUp();\n",
  ],
  [
    'a bun test beside the check',
    "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\nimport { test } from 'bun:test';\n\ndescribeSceneChecks(import.meta.dir);\n\ntest('it runs', () => {});\n",
  ],
  [
    'a describeSceneChecks from another module',
    "import { describeSceneChecks } from './scenes';\n\ndescribeSceneChecks(import.meta.dir);\n",
  ],
  [
    'a describeFrameChecks from the checks entry',
    "import { describeFrameChecks } from '@zgeoff/storyboard/checks';\n\ndescribeFrameChecks(import.meta.dir);\n",
  ],
  ['an import and no call', "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\n"],
])('it still wants a module beside a test file with %s', async (_, source) => {
  const result = await runLintTree(
    { 'scripts/storyboard/storyboard.test.ts': source },
    'scripts/storyboard/storyboard.test.ts',
    {
      'zgeoff/test-beside-module': 'error',
    },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('test-beside-module');
});

test('it sends a test with no module beside it to the e2e/ and evals/ of its package', async () => {
  const directory = await createLintTree(
    {
      'src/parse-entry.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    { 'zgeoff/test-beside-module': 'error' },
  );

  const messages = await runLintMessages(directory, 'zgeoff/test-beside-module', [
    'src/parse-entry.test.ts',
  ]);

  expect(messages).toStrictEqual([
    {
      filename: 'src/parse-entry.test.ts',
      line: 1,
      message:
        'Move this test beside the module it tests: no `parse-entry.<ext>` sits in this directory. A test that runs the built program belongs in `e2e/` of the package that builds it, an evaluation in `evals/` of the package whose code it scores, and a test of the repo config files at the repo root.',
    },
  ]);
});

test('it flags a .test.tsx file with no module beside it', async () => {
  const result = await runLintTree(
    { 'src/view.test.tsx': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n" },
    'src/view.test.tsx',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('view.<ext>');
});

test.each([
  ['parse-entry.ts', 'parse-entry.test.ts'],
  ['view.tsx', 'view.test.ts'],
  ['install.sh', 'install.test.ts'],
  ['turbo.json', 'turbo.test.ts'],
])('it accepts a test beside the module %s', async (module, testFile) => {
  const result = await runLintTree(
    {
      [module]: '',
      [testFile]: "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    testFile,
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it accepts a .test.tsx file beside its module', async () => {
  const result = await runLintTree(
    {
      'view.tsx': '',
      'view.test.tsx': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'view.test.tsx',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it counts neither another test nor a declaration file as the module', async () => {
  const declaration = await runLintTree(
    {
      'src/egress.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'src/egress.d.ts': '',
    },
    'src/egress.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  const otherTest = await runLintTree(
    {
      'egress.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'egress.test.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'egress.test.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(declaration.exitCode).toBe(1);
  expect(declaration.stdout).toInclude('egress.<ext>');
  expect(otherTest.exitCode).toBe(1);
  expect(otherTest.stdout).toInclude('egress.test.<ext>');
});

test('it counts a symlinked module', async () => {
  const directory = await createLintTree(
    {
      'real.ts': '',
      'link.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    { 'zgeoff/test-beside-module': 'error' },
  );

  await symlink(join(directory, 'real.ts'), join(directory, 'link.ts'));

  const result = await runESLintLinter(directory, 'link.test.ts', {
    'zgeoff/test-beside-module': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it accepts a browser suite beside its module', async () => {
  const result = await runLintTree(
    {
      'view.tsx': '',
      'view.browser.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'view.browser.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it flags a browser suite with no module beside it', async () => {
  const result = await runLintTree(
    {
      'src/view.browser.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'src/other.ts': '',
    },
    'src/view.browser.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('view.<ext>');
});

test('it accepts a suite in a configured lane beside its module', async () => {
  const result = await runLintTree(
    {
      'session.ts': '',
      'session.sdk.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'session.sdk.test.ts',
    { 'zgeoff/test-beside-module': ['error', { lanes: ['sdk'] }] },
  );

  expect(result.exitCode).toBe(0);
});

test('it flags a suite in a configured lane with no module beside it', async () => {
  const result = await runLintTree(
    {
      'src/session.sdk.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'src/other.ts': '',
    },
    'src/session.sdk.test.ts',
    { 'zgeoff/test-beside-module': ['error', { lanes: ['sdk'] }] },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('session.<ext>');
});

test('it treats a lane suffix as part of the name until the lane is configured', async () => {
  const result = await runLintTree(
    {
      'session.ts': '',
      'session.sdk.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'session.sdk.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('session.sdk.<ext>');
});

test('it keeps the browser lane when more lanes are configured', async () => {
  const result = await runLintTree(
    {
      'view.tsx': '',
      'view.browser.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'view.browser.test.ts',
    { 'zgeoff/test-beside-module': ['error', { lanes: ['sdk'] }] },
  );

  expect(result.exitCode).toBe(0);
});

test('it flags a test-kind suffix test beside only the base module', async () => {
  const result = await runLintTree(
    {
      'egress-ruleset.ts': '',
      'egress-ruleset.replay.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'egress-ruleset.replay.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('egress-ruleset.replay.<ext>');
});

test.each(['docker', 'host', 'agent-sdk'])(
  'it accepts a suite in the standard %s lane beside its module',
  async (lane) => {
    const result = await runLintTree(
      {
        'session.ts': '',
        [`session.${lane}.test.ts`]:
          "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      },
      `session.${lane}.test.ts`,
      { 'zgeoff/test-beside-module': 'error' },
    );

    expect(result.exitCode).toBe(0);
  },
);

test('it accepts a suite in a lane that the object form of the lanes option declares', async () => {
  const result = await runLintTree(
    {
      'session.ts': '',
      'session.kvm.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'session.kvm.test.ts',
    { 'zgeoff/test-beside-module': ['error', { lanes: { kvm: 60_000 } }] },
  );

  expect(result.exitCode).toBe(0);
});

test('it exempts tests under a root e2e/ or evals/ directory', async () => {
  const e2e = await runLintTree(
    { 'e2e/cli.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n" },
    'e2e/cli.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  const evals = await runLintTree(
    {
      'evals/agent/plan.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'evals/agent/plan.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(e2e.exitCode).toBe(0);
  expect(evals.exitCode).toBe(0);
});

test.each([
  ['an app root e2e/ directory', 'packages/cli/e2e/run.test.ts'],
  ['an app root evals/ directory', 'packages/cli/evals/run.test.ts'],
  ['a package whose directory ends in -e2e', 'apps/cli-e2e/src/run.test.ts'],
])('it exempts a test under %s', async (_, path) => {
  const result = await runLintTree(
    {
      'packages/cli/package.json': '{}',
      'apps/cli-e2e/package.json': '{}',
      [path]: "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    path,
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test.each([
  ['a root integration/ directory', 'integration/checkout.test.ts'],
  ['an app root integration/ directory', 'packages/cli/integration/run.test.ts'],
])('it flags a test under %s', async (_, path) => {
  const result = await runLintTree(
    {
      'packages/cli/package.json': '{}',
      [path]: "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    path,
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('test-beside-module');
});

test('it accepts a test at the repo root with no module beside it', async () => {
  const result = await runLintTree(
    {
      'agent-hook-entries.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'agent-hook-entries.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it flags a test with no module beside it one folder below the repo root', async () => {
  const result = await runLintTree(
    {
      'scripts/agent-hook-entries.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'scripts/agent-hook-entries.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('agent-hook-entries.<ext>');
});

test('it flags a test at a package root linted from that package', async () => {
  const directory = await createLintTree(
    {
      'packages/cli/package.json': '{}',
      'packages/cli/agent-hook-entries.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    { 'zgeoff/test-beside-module': 'error' },
  );

  const result = await runESLintLinter(
    join(directory, 'packages', 'cli'),
    'agent-hook-entries.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('agent-hook-entries.<ext>');
});

test('it flags tests under test-utils/ or an e2e/ directory outside an app root', async () => {
  const testUtils = await runLintTree(
    {
      'test-utils/fixtures.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'test-utils/fixtures.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  const nestedE2E = await runLintTree(
    {
      'packages/cli/e2e/run.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    'packages/cli/e2e/run.test.ts',
    { 'zgeoff/test-beside-module': 'error' },
  );

  expect(testUtils.exitCode).toBe(1);
  expect(testUtils.stdout).toInclude('fixtures.<ext>');
  expect(nestedE2E.exitCode).toBe(1);
  expect(nestedE2E.stdout).toInclude('run.<ext>');
});

test('it anchors the e2e/ exemption on the repo root, not the working directory', async () => {
  const directory = await createLintTree(
    {
      '.git/HEAD': '',
      'e2e/root.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'packages/cli/e2e/run.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    { 'zgeoff/test-beside-module': 'error' },
  );

  const packageCWD = join(directory, 'packages', 'cli');

  const nested = await runLintIn(directory, packageCWD, 'e2e/run.test.ts');
  const root = await runLintIn(directory, packageCWD, join(directory, 'e2e', 'root.test.ts'));

  expect(nested.exitCode).toBe(1);
  expect(nested.stdout).toInclude('run.<ext>');
  expect(root.exitCode).toBe(0);
});

test('it honours a file-level disable comment with a reason', async () => {
  const source = `// oxlint-disable zgeoff/test-beside-module -- tests two configs at once\nimport { test } from 'bun:test';\n\ntest('it runs', () => {});\n`;

  const result = await runOxlintTree({ 'src/configs.test.ts': source }, 'src/configs.test.ts', {
    'zgeoff/test-beside-module': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it reports a lanes option of zgeoff/test-beside-module in a repo that has a rig.config.ts', async () => {
  const files = { 'oven.test.ts': buildTimeoutSource(1000), 'oven.ts': 'export const heat = 1;\n' };

  const result = await runLintTree(
    files,
    'oven.test.ts',
    { 'zgeoff/test-beside-module': ['error', { lanes: ['kiln'] }] },
    new Map(),
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Declare lanes in rig.config.ts only');
});
