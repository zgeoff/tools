import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import { runESLintLinter } from './src/test-utils/run-eslint-linter.ts';
import { runLintIn } from './src/test-utils/run-lint-in.ts';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';
import { runOxlint } from './src/test-utils/run-oxlint.ts';

test('it flags an import across a forbidden edge', async () => {
  const result = await runLintTree(
    {
      'src/config/read-config.ts': "import { run } from '../../scripts/run';\n\nrun();\n",
      'scripts/run.ts': 'export function run(): void {}\n',
    },
    'src/config/read-config.ts',
    {
      'zgeoff/import-zones': [
        'error',
        {
          zones: {
            core: ['src/**'],
            support: ['src/{config,state}/**'],
            stage: ['src/{judge,rules}/**'],
            network: ['src/model/**'],
            tooling: ['scripts/**'],
          },
          edges: [
            { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
            {
              name: 'support',
              from: ['support'],
              allow: ['support'],
              allowTypeOnly: ['**/types.ts'],
              reason: 'support modules sit below the stages',
            },
            { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
          ],
          modules: [
            {
              name: 'network',
              modules: ['node:https', 'node:http'],
              from: ['core'],
              allow: ['network'],
              allowTypeOnly: true,
            },
          ],
          globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
          unzoned: [
            {
              name: 'zone-assignment',
              from: ['core'],
              zones: ['support', 'stage', 'network'],
              ignore: ['**/*.test.ts'],
            },
          ],
          unresolved: [{ name: 'unresolved', from: ['core'] }],
        },
      ],
    },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('import-zones');
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/run.ts (tooling)');
});

test('it accepts an import the zones allow', async () => {
  const result = await runLintTree(
    {
      'src/judge/run-judge.ts':
        "import { readState } from '../state/read-state';\nimport { split } from './split';\n\nreadState(split());\n",
      'src/state/read-state.ts': 'export function readState(): void {}\n',
      'src/judge/split.ts': 'export function split(): void {}\n',
    },
    'src/judge/run-judge.ts',
    {
      'zgeoff/import-zones': [
        'error',
        {
          zones: {
            core: ['src/**'],
            support: ['src/{config,state}/**'],
            stage: ['src/{judge,rules}/**'],
            network: ['src/model/**'],
            tooling: ['scripts/**'],
          },
          edges: [
            { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
            {
              name: 'support',
              from: ['support'],
              allow: ['support'],
              allowTypeOnly: ['**/types.ts'],
              reason: 'support modules sit below the stages',
            },
            { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
          ],
          modules: [
            {
              name: 'network',
              modules: ['node:https', 'node:http'],
              from: ['core'],
              allow: ['network'],
              allowTypeOnly: true,
            },
          ],
          globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
          unzoned: [
            {
              name: 'zone-assignment',
              from: ['core'],
              zones: ['support', 'stage', 'network'],
              ignore: ['**/*.test.ts'],
            },
          ],
          unresolved: [{ name: 'unresolved', from: ['core'] }],
        },
      ],
    },
  );

  expect(result.exitCode).toBe(0);
});

test('it flags an import into a zone outside the allow list, with the reason', async () => {
  const result = await runLintTree(
    {
      'src/config/read-config.ts': "import { judge } from '../judge/judge.ts';\n\njudge();\n",
      'src/judge/judge.ts': 'export function judge(): void {}\n',
    },
    'src/config/read-config.ts',
    {
      'zgeoff/import-zones': [
        'error',
        {
          zones: {
            core: ['src/**'],
            support: ['src/{config,state}/**'],
            stage: ['src/{judge,rules}/**'],
            network: ['src/model/**'],
            tooling: ['scripts/**'],
          },
          edges: [
            { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
            {
              name: 'support',
              from: ['support'],
              allow: ['support'],
              allowTypeOnly: ['**/types.ts'],
              reason: 'support modules sit below the stages',
            },
            { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
          ],
          modules: [
            {
              name: 'network',
              modules: ['node:https', 'node:http'],
              from: ['core'],
              allow: ['network'],
              allowTypeOnly: true,
            },
          ],
          globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
          unzoned: [
            {
              name: 'zone-assignment',
              from: ['core'],
              zones: ['support', 'stage', 'network'],
              ignore: ['**/*.test.ts'],
            },
          ],
          unresolved: [{ name: 'unresolved', from: ['core'] }],
        },
      ],
    },
  );

  expect(result.exitCode).toBe(1);

  expect(result.stdout).toInclude(
    'support: support must not import src/judge/judge.ts (core, stage) — support modules sit below the stages',
  );
});

test('it flags a stage that imports another stage but not its own folder', async () => {
  const files = {
    'src/judge/run-judge.ts': "import { split } from '../rules/split';\n\nsplit();\n",
    'src/rules/split.ts': 'export function split(): void {}\n',
  };

  const result = await runLintTree(files, 'src/judge/run-judge.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('stages: stage must not import src/rules/split.ts (core, stage)');
});

test('it accepts a type-only import where the edge allows one', async () => {
  const files = {
    'src/config/read-config.ts':
      "import type { Verdict } from '../judge/types';\n\nexport const verdict: Verdict = 'allow';\n",
    'src/judge/types.ts': "export type Verdict = 'allow' | 'deny';\n",
  };

  const result = await runLintTree(files, 'src/config/read-config.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test('it flags a type-only import of a file the edge does not exempt', async () => {
  const files = {
    'src/config/read-config.ts':
      "import { type Verdict } from '../judge/judge';\n\nexport const verdict: Verdict = 'allow';\n",
    'src/judge/judge.ts': "export type Verdict = 'allow' | 'deny';\n",
  };

  const result = await runLintTree(files, 'src/config/read-config.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('support: support must not import src/judge/judge.ts');
});

test('it judges re-exports, dynamic imports, require calls and import types', async () => {
  const source = [
    "export { run } from '../../scripts/run';",
    "export * from '../../scripts/run';",
    "await import('../../scripts/run');",
    'require(`../../scripts/run`);',
    "import.meta.require('../../scripts/run');",
    "export type Run = import('../../scripts/run').Run;",
    '',
  ].join('\n');

  const files = {
    'src/model/send.ts': source,
    'scripts/run.ts': 'export type Run = () => void;\nexport function run(): void {}\n',
  };

  const result = await runLintTree(files, 'src/model/send.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  const reports = result.stdout.match(/core-no-tooling: /gu) ?? [];

  expect(result.exitCode).toBe(1);
  expect(reports).toHaveLength(6);
});

test('it flags a computed import.meta.require call and import.meta.require used as a value', async () => {
  const files = {
    'src/state/load.ts': [
      "const name = process.argv[2] ?? 'run';",
      'import.meta.require(name);',
      'const load = import.meta.require;',
      'load(name);',
      '',
    ].join('\n'),
  };

  const result = await runLintTree(files, 'src/state/load.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  const reports = result.stdout.match(/unresolved: cannot check a computed import specifier/gu);

  expect(result.exitCode).toBe(1);
  expect(reports).toHaveLength(2);
});

test('it flags a restricted module outside its zones', async () => {
  const files = {
    'src/state/send.ts': "import { request } from 'node:https';\n\nrequest('https://x.test');\n",
  };

  const result = await runLintTree(files, 'src/state/send.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('network: node:https is allowed only in network');
});

test('it restricts every module that a name ending in * prefixes, and node:* every builtin', async () => {
  const source = [
    "import { readFile } from 'node:fs';",
    "import { join } from 'path';",
    "import { Database } from 'bun:sqlite';",
    "import { shared } from '@scope/shared';",
    "import { other } from '@scopes/other';",
    '',
  ].join('\n');

  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'] },
        modules: [{ name: 'neutral', modules: ['node:*', '@scope/*'], allow: [] }],
      },
    ],
  };

  const result = await runOxlintTree({ 'src/read.ts': source }, 'src/read.ts', rules);

  const reports = result.stdout.match(/neutral: \S+ is allowed only in no zone/gu);

  expect(result.exitCode).toBe(1);

  expect(reports).toStrictEqual([
    'neutral: node:fs is allowed only in no zone',
    'neutral: path is allowed only in no zone',
    'neutral: @scope/shared is allowed only in no zone',
  ]);
});

test('it accepts a restricted module inside its zone, out of scope, or imported for types', async () => {
  const files = {
    'src/model/send.ts': "import { request } from 'https';\n\nrequest('https://x.test');\n",
    'src/state/agent.ts':
      "import type { Agent } from 'node:https';\n\nexport const agents: Agent[] = [];\n",
    'scripts/send.ts': "import { request } from 'node:https';\n\nrequest('https://x.test');\n",
  };

  const directory = await createLintTree(files, {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  // Each oxlint run loads the JS plugin, and three runs at once exceed the unit time limit on a
  // two-core host, so one run lints all three files.
  const result = await runOxlint(
    [
      '-c',
      join(directory, '.oxlintrc.json'),
      '--report-unused-disable-directives-severity',
      'error',
      'src/model/send.ts',
      'src/state/agent.ts',
      'scripts/send.ts',
    ],
    directory,
  );

  expect(result.exitCode).toBe(0);
});

test('it flags a restricted global call outside its zones', async () => {
  const files = {
    'src/state/send.ts':
      "await fetch('https://x.test');\nawait globalThis.fetch('https://x.test');\n",
    'src/model/send.ts': "await fetch('https://x.test');\n",
  };

  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  };

  const directory = await createLintTree(files, rules);
  const outside = await runESLintLinter(directory, 'src/state/send.ts', rules);
  const inside = await runESLintLinter(directory, 'src/model/send.ts', rules);

  expect(outside.exitCode).toBe(1);
  expect(outside.stdout.match(/network: fetch\(\) is allowed only in network/gu)).toHaveLength(2);
  expect(inside.exitCode).toBe(0);
});

test('it flags a file that belongs to none of the required zones, unless ignored', async () => {
  const files = {
    'src/stray/run.ts': 'export const answer = 42;\n',
    'src/stray/run.test.ts': 'export const answer = 42;\n',
  };

  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  };

  const directory = await createLintTree(files, rules);
  const stray = await runESLintLinter(directory, 'src/stray/run.ts', rules);
  const ignored = await runESLintLinter(directory, 'src/stray/run.test.ts', rules);

  expect(stray.exitCode).toBe(1);

  expect(stray.stdout).toInclude(
    'zone-assignment: this file belongs to none of support, stage, network',
  );

  expect(ignored.exitCode).toBe(0);
});

test('it flags an unresolved relative import and a computed specifier', async () => {
  const files = {
    'src/state/read.ts': "import { gone } from './gone';\n\nawait import(gone);\n",
  };

  const result = await runLintTree(files, 'src/state/read.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('unresolved: cannot resolve ./gone');
  expect(result.stdout).toInclude('unresolved: cannot check a computed import specifier');
});

test('it resolves the package’s own name through its exports and conditions', async () => {
  const manifest = {
    name: 'demo',
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './internal': { 'demo-source': './scripts/run.ts', default: './dist/run.js' },
    },
  };

  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'], tooling: ['scripts/**'] },
        conditions: ['demo-source'],
        edges: [{ name: 'core-no-tooling', from: ['core'], to: ['tooling'] }],
      },
    ],
  };

  const files = {
    'package.json': JSON.stringify(manifest),
    'src/index.ts': "import { run } from 'demo/internal';\n\nrun();\n",
    'scripts/run.ts': 'export function run(): void {}\n',
  };

  const result = await runLintTree(files, 'src/index.ts', rules);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/run.ts');
});

test('it resolves a .js specifier to the .ts source beside it', async () => {
  const files = {
    'src/config/read-config.ts': "import { run } from '../../scripts/run.js';\n\nrun();\n",
    'scripts/run.ts': 'export function run(): void {}\n',
  };

  const result = await runLintTree(files, 'src/config/read-config.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/run.ts');
});

test('it resolves a specifier with a bundler query to the file before the query', async () => {
  const files = {
    'src/config/theme.ts': "import styles from '../../scripts/styles.css?url';\n\nstyles;\n",
    'scripts/styles.css': 'body {}\n',
  };

  const result = await runLintTree(files, 'src/config/theme.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/styles.css');
});

test('it honours a next-line disable comment with a reason on a forbidden edge', async () => {
  const source = [
    '// oxlint-disable-next-line zgeoff/import-zones -- GEO-1 moves run into src/',
    "import { run } from '../../scripts/run';",
    '',
    'run();',
    '',
  ].join('\n');

  const files = {
    'src/config/read-config.ts': source,
    'scripts/run.ts': 'export function run(): void {}\n',
  };

  const result = await runOxlintTree(files, 'src/config/read-config.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test('it exempts an allow zone inside a to zone', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'], mods: ['mods/**'], contract: ['mods/app/contract/**'] },
        edges: [{ name: 'apart', from: ['core'], to: ['mods'], allow: ['contract'] }],
      },
    ],
  };

  const files = {
    'src/read.ts': "import { shape } from '../mods/app/contract/shape';\n\nshape();\n",
    'src/hook.ts': "import { hook } from '../mods/app/hook';\n\nhook();\n",
    'mods/app/contract/shape.ts': 'export function shape(): void {}\n',
    'mods/app/hook.ts': 'export function hook(): void {}\n',
  };

  const directory = await createLintTree(files, rules);
  const contract = await runESLintLinter(directory, 'src/read.ts', rules);
  const hook = await runESLintLinter(directory, 'src/hook.ts', rules);

  expect(contract.exitCode).toBe(0);
  expect(hook.exitCode).toBe(1);
  expect(hook.stdout).toInclude('apart: core must not import mods/app/hook.ts (mods)');
});

test('it rejects an edge with neither to nor allow', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      { zones: { core: ['src/**'] }, edges: [{ name: 'empty', from: ['core'] }] },
    ],
  };

  const result = await runOxlintTree(
    { 'src/read.ts': 'export const a = 1;\n' },
    'src/read.ts',
    rules,
  );

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toInclude("Options validation failed for rule 'zgeoff/import-zones'");
});

test('it resolves # imports and export patterns through the package manifest', async () => {
  const manifest = {
    name: 'demo',
    imports: { '#tools/*': './scripts/*.ts', '#parser': 'oxc-parser' },
    exports: { '.': './src/index.ts', './*': ['./scripts/*.ts'] },
  };

  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'], tooling: ['scripts/**'] },
        edges: [{ name: 'core-no-tooling', from: ['core'], to: ['tooling'] }],
        modules: [{ name: 'parser', modules: ['oxc-parser'], from: ['core'], allow: [] }],
      },
    ],
  };

  const source = [
    "import { run } from '#tools/run';",
    "import { build } from 'demo/build';",
    "import { parse } from '#parser';",
    '',
    'run(build(parse));',
    '',
  ].join('\n');

  const files = {
    'package.json': JSON.stringify(manifest),
    'src/index.ts': source,
    'scripts/run.ts': 'export function run(): void {}\n',
    'scripts/build.ts': 'export function build(): void {}\n',
  };

  const result = await runLintTree(files, 'src/index.ts', rules);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/run.ts');
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/build.ts');
  expect(result.stdout).toInclude('parser: oxc-parser is allowed only in no zone');
});

test.each([
  ['the root entry', { '.': './src/index.ts' }, '@demo/store', 'packages/store (store)'],
  [
    'a named entry',
    { '.': './src/index.ts', './testing': './src/testing/index.ts' },
    '@demo/store/testing',
    'packages/store/testing (store, testing)',
  ],
  ['a * pattern key', { './*': './src/*.ts' }, '@demo/store/rows', 'packages/store/rows (store)'],
  [
    'a package with no exports map',
    undefined,
    '@demo/store/src/rows',
    'packages/store/src/rows (store)',
  ],
  [
    'a conditional root entry',
    { import: './src/index.ts', default: './src/index.cjs' },
    '@demo/store',
    'packages/store (store)',
  ],
])(
  'it maps a workspace import of %s to the path in the package folder',
  async (_entry, exports, specifier, target) => {
    const files = {
      'packages/store/package.json': JSON.stringify({ name: '@demo/store', exports }),
      'packages/app/src/run.ts': `import { store } from '${specifier}';\n\nexport const all = [store];\n`,
    };

    const result = await runLintTree(files, 'packages/app/src/run.ts', {
      'zgeoff/import-zones': [
        'error',
        {
          zones: {
            app: ['packages/app{,/**}'],
            store: ['packages/store{,/**}'],
            testing: ['packages/**/testing{,/**}'],
          },
          workspaces: ['packages/*'],
          edges: [
            { name: 'no-testing', from: ['app'], to: ['testing'] },
            { name: 'to-store', from: ['app'], to: ['store'] },
          ],
          modules: [{ name: 'store-module', modules: ['@demo/store'], allow: [] }],
          unresolved: [{ name: 'unresolved', from: ['app'] }],
          selfImports: [{ name: 'self', from: ['app', 'store'] }],
        },
      ],
    });

    expect(result.stdout).toInclude(`app must not import ${target}`);
    expect(result.stdout).not.toInclude('store-module');
    expect(result.stdout).not.toInclude('unresolved:');
  },
);

test.each([
  ['a subpath no key lists', { '.': './src/index.ts' }, '@demo/store/src/rows'],
  [
    'a subpath a null key blocks',
    { './*': './src/*.ts', './internal/*': null },
    '@demo/store/internal/rows',
  ],
  ['a subpath beside a string exports field', './src/index.ts', '@demo/store/rows'],
  [
    'the root of an exports map with only named entries',
    { './testing': './src/testing.ts' },
    '@demo/store',
  ],
  ['the root of an empty exports map', {}, '@demo/store'],
])('it reports a workspace import of %s as unresolved', async (_entry, exports, specifier) => {
  const files = {
    'packages/store/package.json': JSON.stringify({ name: '@demo/store', exports }),
    'packages/app/src/run.ts': `import { store } from '${specifier}';\n\nexport const all = [store];\n`,
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          app: ['packages/app{,/**}'],
          store: ['packages/store{,/**}'],
          testing: ['packages/**/testing{,/**}'],
        },
        workspaces: ['packages/*'],
        edges: [
          { name: 'no-testing', from: ['app'], to: ['testing'] },
          { name: 'to-store', from: ['app'], to: ['store'] },
        ],
        modules: [{ name: 'store-module', modules: ['@demo/store'], allow: [] }],
        unresolved: [{ name: 'unresolved', from: ['app'] }],
        selfImports: [{ name: 'self', from: ['app', 'store'] }],
      },
    ],
  });

  expect(result.stdout).toInclude(`unresolved: cannot resolve ${specifier}`);
  expect(result.stdout).not.toInclude('to-store:');
});

test('it reads a workspace glob written with a leading ./', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { app: ['packages/app/**'], store: ['packages/store{,/**}'] },
        workspaces: ['./packages/*'],
        edges: [{ name: 'to-store', from: ['app'], to: ['store'] }],
      },
    ],
  };

  const files = {
    'packages/store/package.json': JSON.stringify({ name: '@demo/store' }),
    'packages/app/src/run.ts':
      "import { store } from '@demo/store';\n\nexport const all = [store];\n",
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', rules);

  expect(result.stdout).toInclude('to-store: app must not import packages/store (store)');
});

test('it leaves a package below the workspace glob’s depth a module', async () => {
  const files = {
    'packages/group/store/package.json': JSON.stringify({ name: '@demo/store' }),
    'packages/app/src/run.ts':
      "import { store } from '@demo/store';\n\nexport const all = [store];\n",
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          app: ['packages/app{,/**}'],
          store: ['packages/store{,/**}'],
          testing: ['packages/**/testing{,/**}'],
        },
        workspaces: ['packages/*'],
        edges: [
          { name: 'no-testing', from: ['app'], to: ['testing'] },
          { name: 'to-store', from: ['app'], to: ['store'] },
        ],
        modules: [{ name: 'store-module', modules: ['@demo/store'], allow: [] }],
        unresolved: [{ name: 'unresolved', from: ['app'] }],
        selfImports: [{ name: 'self', from: ['app', 'store'] }],
      },
    ],
  });

  expect(result.stdout).toInclude('store-module: @demo/store is allowed only in no zone');
});

test('it keeps a builtin a module when a workspace package shares its name', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { app: ['packages/app/**'] },
        workspaces: ['packages/*'],
        modules: [{ name: 'neutral', modules: ['node:*'], from: ['app'], allow: [] }],
        unresolved: [{ name: 'unresolved', from: ['app'] }],
      },
    ],
  };

  const files = {
    'packages/path/package.json': JSON.stringify({ name: 'path', exports: {} }),
    'packages/app/src/run.ts': "import { join } from 'path';\n\nexport const all = [join];\n",
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', rules);

  expect(result.stdout).toInclude('neutral: path is allowed only in no zone');
  expect(result.stdout).not.toInclude('unresolved:');
});

test('it keeps a builtin a module when the file’s own package shares its name', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'] },
        modules: [{ name: 'neutral', modules: ['node:*'], from: ['core'], allow: [] }],
        selfImports: [{ name: 'self', from: ['core'] }],
      },
    ],
  };

  const files = {
    'package.json': JSON.stringify({ name: 'path', exports: { '.': './src/index.ts' } }),
    'src/index.ts': 'export const root = 1;\n',
    'src/run.ts': "import { join } from 'path';\n\nexport const all = [join];\n",
  };

  const result = await runLintTree(files, 'src/run.ts', rules);

  expect(result.stdout).toInclude('neutral: path is allowed only in no zone');
  expect(result.stdout).not.toInclude('self:');
});

test('it keeps a builtin a module when a # import maps to its name', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { app: ['packages/app/**'] },
        workspaces: ['packages/*'],
        modules: [{ name: 'neutral', modules: ['node:*'], from: ['app'], allow: [] }],
        unresolved: [{ name: 'unresolved', from: ['app'] }],
      },
    ],
  };

  const files = {
    'packages/path/package.json': JSON.stringify({ name: 'path', exports: {} }),
    'packages/app/package.json': JSON.stringify({
      name: '@demo/app',
      imports: { '#path': 'path' },
    }),
    'packages/app/src/run.ts': "import { join } from '#path';\n\nexport const all = [join];\n",
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', rules);

  expect(result.stdout).toInclude('neutral: path is allowed only in no zone');
  expect(result.stdout).not.toInclude('unresolved:');
});

test('it maps a # import that names a workspace package as that name', async () => {
  const files = {
    'packages/store/package.json': JSON.stringify({
      name: '@demo/store',
      exports: { './testing': './src/testing/index.ts' },
    }),
    'packages/app/package.json': JSON.stringify({
      name: '@demo/app',
      imports: { '#store-testing': '@demo/store/testing' },
    }),
    'packages/app/src/run.ts':
      "import { fake } from '#store-testing';\n\nexport const all = [fake];\n",
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          app: ['packages/app{,/**}'],
          store: ['packages/store{,/**}'],
          testing: ['packages/**/testing{,/**}'],
        },
        workspaces: ['packages/*'],
        edges: [
          { name: 'no-testing', from: ['app'], to: ['testing'] },
          { name: 'to-store', from: ['app'], to: ['store'] },
        ],
        modules: [{ name: 'store-module', modules: ['@demo/store'], allow: [] }],
        unresolved: [{ name: 'unresolved', from: ['app'] }],
        selfImports: [{ name: 'self', from: ['app', 'store'] }],
      },
    ],
  });

  expect(result.stdout).toInclude(
    'no-testing: app must not import packages/store/testing (store, testing)',
  );
});

test('it reports no self-import for another workspace package', async () => {
  const files = {
    'packages/store/package.json': JSON.stringify({ name: '@demo/store' }),
    'packages/app/package.json': JSON.stringify({ name: '@demo/app' }),
    'packages/app/src/run.ts':
      "import { store } from '@demo/store';\n\nexport const all = [store];\n",
  };

  const result = await runLintTree(files, 'packages/app/src/run.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          app: ['packages/app{,/**}'],
          store: ['packages/store{,/**}'],
          testing: ['packages/**/testing{,/**}'],
        },
        workspaces: ['packages/*'],
        edges: [
          { name: 'no-testing', from: ['app'], to: ['testing'] },
          { name: 'to-store', from: ['app'], to: ['store'] },
        ],
        modules: [{ name: 'store-module', modules: ['@demo/store'], allow: [] }],
        unresolved: [{ name: 'unresolved', from: ['app'] }],
        selfImports: [{ name: 'self', from: ['app', 'store'] }],
      },
    ],
  });

  expect(result.stdout).toInclude('to-store:');
  expect(result.stdout).not.toInclude('self:');
});

test('it flags an import of the file’s own package by name, and accepts a relative one', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { store: ['packages/store/**'] },
        workspaces: ['packages/*'],
        selfImports: [
          { name: 'self', from: ['store'], reason: 'a package imports itself by path' },
        ],
      },
    ],
  };

  const files = {
    'packages/store/package.json': JSON.stringify({
      name: '@demo/store',
      exports: { '.': './src/index.ts' },
    }),
    'packages/store/src/index.ts': 'export const store = 1;\n',
    'packages/store/src/by-name.ts':
      "import { store } from '@demo/store';\n\nexport const all = [store];\n",
    'packages/store/src/by-path.ts':
      "import { store } from './index';\n\nexport const all = [store];\n",
  };

  const directory = await createLintTree(files, rules);
  const byName = await runLintIn(directory, directory, 'packages/store/src/by-name.ts');
  const byPath = await runLintIn(directory, directory, 'packages/store/src/by-path.ts');

  expect(byName.exitCode).toBe(1);

  expect(byName.stdout).toInclude(
    'self: @demo/store names the package this file belongs to; import it by a relative path — a package imports itself by path',
  );

  expect(byPath.exitCode).toBe(0);
});

test('it flags a # import that maps to the file’s own package name', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'] },
        selfImports: [{ name: 'self', from: ['core'] }],
      },
    ],
  };

  const files = {
    'package.json': JSON.stringify({
      name: '@demo/store',
      exports: { '.': './src/index.ts' },
      imports: { '#self': '@demo/store' },
    }),
    'src/index.ts': 'export const store = 1;\n',
    'src/run.ts': "import { store } from '#self';\n\nexport const all = [store];\n",
  };

  const result = await runLintTree(files, 'src/run.ts', rules);

  expect(result.stdout).toInclude(
    'self: #self names the package this file belongs to; import it by a relative path',
  );
});

test('it reports an own-package subpath the exports omit as a self-import and unresolved', async () => {
  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'] },
        selfImports: [{ name: 'self', from: ['core'] }],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  };

  const files = {
    'package.json': JSON.stringify({ name: '@demo/store', exports: { '.': './src/index.ts' } }),
    'src/index.ts': 'export const store = 1;\n',
    'src/run.ts': "import { hidden } from '@demo/store/private';\n\nexport const all = [hidden];\n",
  };

  const result = await runLintTree(files, 'src/run.ts', rules);

  expect(result.stdout).toInclude(
    'self: @demo/store/private names the package this file belongs to; import it by a relative path',
  );

  expect(result.stdout).toInclude('unresolved: cannot resolve @demo/store/private');
});

test('it accepts a call of a local binding named like a restricted global', async () => {
  const source = [
    "import { fetch } from 'undici';",
    '',
    "await fetch('https://x.test');",
    '',
    'export function send(self: { fetch: (url: string) => void }): void {',
    "  self.fetch('https://x.test');",
    '}',
    '',
  ].join('\n');

  const result = await runLintTree({ 'src/state/send.ts': source }, 'src/state/send.ts', {
    'zgeoff/import-zones': [
      'error',
      {
        zones: {
          core: ['src/**'],
          support: ['src/{config,state}/**'],
          stage: ['src/{judge,rules}/**'],
          network: ['src/model/**'],
          tooling: ['scripts/**'],
        },
        edges: [
          { name: 'core-no-tooling', from: ['core'], to: ['tooling'] },
          {
            name: 'support',
            from: ['support'],
            allow: ['support'],
            allowTypeOnly: ['**/types.ts'],
            reason: 'support modules sit below the stages',
          },
          { name: 'stages', from: ['stage'], allow: ['support'], allowWithin: 'src/*' },
        ],
        modules: [
          {
            name: 'network',
            modules: ['node:https', 'node:http'],
            from: ['core'],
            allow: ['network'],
            allowTypeOnly: true,
          },
        ],
        globals: [{ name: 'network', globals: ['fetch'], from: ['core'], allow: ['network'] }],
        unzoned: [
          {
            name: 'zone-assignment',
            from: ['core'],
            zones: ['support', 'stage', 'network'],
            ignore: ['**/*.test.ts'],
          },
        ],
        unresolved: [{ name: 'unresolved', from: ['core'] }],
      },
    ],
  });

  expect(result.exitCode).toBe(0);
});

test('it picks the longer export pattern when two share a prefix', async () => {
  const manifest = { name: 'demo', exports: { './*': './src/*.ts', './*.js': './scripts/*.ts' } };

  const rules = {
    'zgeoff/import-zones': [
      'error',
      {
        zones: { core: ['src/**'], tooling: ['scripts/**'] },
        edges: [{ name: 'core-no-tooling', from: ['core'], to: ['tooling'] }],
      },
    ],
  };

  const files = {
    'package.json': JSON.stringify(manifest),
    'src/index.ts': "import { run } from 'demo/run.js';\n\nrun();\n",
    'scripts/run.ts': 'export function run(): void {}\n',
  };

  const result = await runLintTree(files, 'src/index.ts', rules);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('core-no-tooling: core must not import scripts/run.ts');
});
