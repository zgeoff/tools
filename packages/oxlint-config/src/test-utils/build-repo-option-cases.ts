import type { FileTree } from './create-lint-tree.ts';

export interface RepoOptionCase {
  title: string;
  rule: string;
  setting: unknown;
  files: FileTree;
  target: string;
  reports: boolean;
}

interface RepoOption {
  rule: string;
  option: Record<string, unknown>;
  files: FileTree;
  target: string;
  reportsWithOption: boolean;
}

const loaderSource = 'export function jsx(): number {\n  return 1;\n}\n';

const featureFolderFiles = Object.fromEntries(
  [
    ['apply-a', 'applyA'],
    ['apply-b', 'applyB'],
    ['charge-c', 'chargeC'],
    ['charge-d', 'chargeD'],
    ['create-e', 'createE'],
    ['format-f', 'formatF'],
    ['parse-g', 'parseG'],
    ['read-h', 'readH'],
    ['send-i', 'sendI'],
    ['to-j', 'toJ'],
  ].map(([file, name]) => [`packages/api/src/${file}.ts`, `export const ${name} = 1;\n`]),
);

const repoOptions: readonly RepoOption[] = [
  {
    rule: 'zgeoff/file-named-for-export',
    option: { loaderFiles: [{ files: ['**/jsx-runtime.ts'] }] },
    files: { 'src/jsx-runtime.ts': loaderSource },
    target: 'src/jsx-runtime.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/file-named-for-export',
    option: { pending: ['packages/api'] },
    files: {
      'packages/api/package.json': '{ "name": "api" }',
      'packages/api/src/jsx-runtime.ts': loaderSource,
    },
    target: 'packages/api/src/jsx-runtime.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/function-verb',
    option: { exemptNames: ['executeQuery'] },
    files: { 'src/execute-query.ts': 'export function executeQuery(): void {}\n' },
    target: 'src/execute-query.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/verb-contract',
    option: { exemptNames: ['buildThing'] },
    files: {
      'src/build-thing.ts':
        'export async function buildThing(): Promise<number> {\n  return await Promise.resolve(1);\n}\n',
    },
    target: 'src/build-thing.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/no-abbreviated-names',
    option: { allowedKeys: [{ key: 'mgr', module: 'kettle-lib' }] },
    files: {
      'src/pot.ts':
        "import { createPot } from 'kettle-lib';\n\nexport const pot = createPot({ mgr: 1 });\n",
    },
    target: 'src/pot.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/test-beside-module',
    option: { lanes: ['kvm'] },
    files: {
      'src/session.ts': 'export const session = 1;\n',
      'src/session.kvm.test.ts': "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
    },
    target: 'src/session.kvm.test.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/max-test-timeout',
    option: { lanes: { browser: 90_000 } },
    files: {
      'src/session.ts': 'export const session = 1;\n',
      'src/session.browser.test.ts':
        "import { test } from 'bun:test';\n\ntest('it runs', () => {}, 90_000);\n",
    },
    target: 'src/session.browser.test.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/feature-folders',
    option: { pending: ['packages/api'] },
    files: { 'packages/api/package.json': '{ "name": "api" }', ...featureFolderFiles },
    target: 'packages/api',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/no-domain-io',
    option: { allow: ['Date.now'] },
    files: { 'modules/tea/src/brewed-at-ms.ts': 'export const brewedAtMs = Date.now();\n' },
    target: 'modules/tea/src/brewed-at-ms.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/no-unported-call',
    option: { ignore: ['services/api/src/migrations/*.ts'] },
    files: {
      'services/api/src/migrations/brewed-at-ms.ts': 'export const brewedAtMs = Date.now();\n',
    },
    target: 'services/api/src/migrations/brewed-at-ms.ts',
    reportsWithOption: false,
  },
  {
    rule: 'zgeoff/no-restricted-words',
    option: { words: ['kettle'] },
    files: { 'src/label.ts': "export const label = 'kettle lid';\n" },
    target: 'src/label.ts',
    reportsWithOption: true,
  },
  {
    rule: 'zgeoff/import-zones',
    option: {
      zones: { core: ['src/**'] },
      modules: [{ name: 'no-fs', modules: ['node:fs'], from: ['core'], allow: [] }],
    },
    files: {
      'src/read.ts':
        "import { readFileSync } from 'node:fs';\n\nexport const read = readFileSync('kettle.txt');\n",
    },
    target: 'src/read.ts',
    reportsWithOption: true,
  },
];

export function buildRepoOptionCases(): RepoOptionCase[] {
  return repoOptions.flatMap((entry) => {
    const keys = Object.keys(entry.option).join(', ');
    const base = { rule: entry.rule, files: entry.files, target: entry.target };

    return [
      {
        ...base,
        title: `${entry.rule} with no ${keys} option`,
        setting: 'error',
        reports: !entry.reportsWithOption,
      },
      {
        ...base,
        title: `${entry.rule} with the ${keys} option in the root rules`,
        setting: ['error', entry.option],
        reports: entry.reportsWithOption,
      },
    ];
  });
}
