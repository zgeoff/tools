import { expect, test } from 'bun:test';
import type { TypecheckPlan, TypecheckPlanInput } from './pick-typecheck-plan.ts';
import { pickTypecheckPlan } from './pick-typecheck-plan.ts';

test.each<
  [string, Partial<TypecheckPlanInput> & { readonly files?: readonly string[] }, TypecheckPlan]
>([
  [
    'skips a branch that changes no file a typecheck reads',
    { files: ['README.md', 'apps/lid/notes.md', '.github/workflows/brew.yml'] },
    { kind: 'skip', reason: 'the branch changes no file that a typecheck reads' },
  ],
  [
    'skips a branch with no changed files',
    { files: [] },
    { kind: 'skip', reason: 'the branch changes no file that a typecheck reads' },
  ],
  [
    'narrows turbo to the package that holds each changed file',
    { files: ['libs/spout/src/pour.ts', 'apps/lid/README.md'] },
    {
      kind: 'scoped',
      packageNames: ['@kettle/spout'],
      command:
        "tsrs --fast --noEmit && turbo run typecheck '--filter=...@kettle/spout' --concurrency=2 -- --checkers 2",
    },
  ],
  [
    'gives a file in a nested package to the nested package, and lists each package once',
    { files: ['apps/lid/hinge/src/swing.ts', 'apps/lid/hinge/package.json', 'apps/lid/a.tsx'] },
    {
      kind: 'scoped',
      packageNames: ['@kettle/lid', '@kettle/lid-hinge'],
      command:
        "tsrs --fast --noEmit && turbo run typecheck '--filter=...@kettle/lid' '--filter=...@kettle/lid-hinge' --concurrency=2 -- --checkers 2",
    },
  ],
  [
    'runs the whole typecheck for a root tsconfig',
    { files: ['libs/spout/src/pour.ts', 'tsconfig.json'] },
    {
      kind: 'whole',
      reason: 'the branch changes tsconfig.json, which no workspace package holds',
    },
  ],
  [
    'runs the whole typecheck for the lockfile',
    { files: ['bun.lock'] },
    { kind: 'whole', reason: 'the branch changes bun.lock, which no workspace package holds' },
  ],
  [
    'runs the whole typecheck for a root script outside every package',
    { files: ['scripts/brew.ts'] },
    {
      kind: 'whole',
      reason: 'the branch changes scripts/brew.ts, which no workspace package holds',
    },
  ],
  [
    'runs the whole typecheck for a file that turbo.json lists in globalDependencies, even inside a package',
    { files: ['apps/lid/src/brew.d.ts'] },
    {
      kind: 'whole',
      reason:
        'the branch changes apps/lid/src/brew.d.ts, which the turbo config lists in globalDependencies',
    },
  ],
  [
    'skips a negated globalDependencies entry',
    { files: ['ignored.md'] },
    { kind: 'skip', reason: 'the branch changes no file that a typecheck reads' },
  ],
  [
    'runs the whole typecheck for a globalDependencies entry that starts with ./',
    { files: ['config/brew.yaml'] },
    {
      kind: 'whole',
      reason:
        'the branch changes config/brew.yaml, which the turbo config lists in globalDependencies',
    },
  ],
  [
    'skips a file that a ! entry of globalDependencies takes back out',
    { files: ['config/local.yaml'] },
    { kind: 'skip', reason: 'the branch changes no file that a typecheck reads' },
  ],
  [
    'runs the whole typecheck for a globalDependencies file in a repo it cannot narrow',
    { files: ['config/brew.yaml'], scope: { kind: 'none', reason: 'turbo ls failed' } },
    { kind: 'whole', reason: 'turbo ls failed' },
  ],
  [
    'leaves a longer task name that starts with typecheck alone',
    { files: ['libs/spout/src/pour.ts'], script: 'turbo run typecheck-extra' },
    {
      kind: 'whole',
      reason: 'the typecheck script holds no single `turbo run typecheck` to narrow',
    },
  ],
  [
    'runs the whole typecheck for any changed file when it cannot read the turbo config',
    { files: ['schema.yaml'], globalDependencies: null },
    { kind: 'whole', reason: "chex cannot read the turbo config's globalDependencies" },
  ],
  [
    'runs the whole typecheck when a non-breaking space could change how sh splits the script',
    { files: ['libs/spout/src/pour.ts'], script: 'turbo run typecheck\u00A0-extra' },
    {
      kind: 'whole',
      reason: 'the typecheck script holds no single `turbo run typecheck` to narrow',
    },
  ],
  [
    'runs the whole typecheck when a redirect follows the task with no space',
    { files: ['libs/spout/src/pour.ts'], script: 'turbo run typecheck>check.log' },
    {
      kind: 'whole',
      reason: 'the typecheck script holds no single `turbo run typecheck` to narrow',
    },
  ],
  [
    'runs the whole typecheck in a repo it cannot narrow',
    {
      files: ['libs/spout/src/pour.ts'],
      scope: { kind: 'none', reason: 'turbo is not installed' },
    },
    { kind: 'whole', reason: 'turbo is not installed' },
  ],
  [
    'runs the whole typecheck when it cannot read the branch',
    { branchFiles: { kind: 'unread', reason: 'no merge base' } },
    { kind: 'whole', reason: 'no merge base' },
  ],
  [
    'runs the whole typecheck when the script runs turbo typecheck twice',
    {
      files: ['libs/spout/src/pour.ts'],
      script: 'turbo run typecheck && turbo run typecheck --force',
    },
    {
      kind: 'whole',
      reason: 'the typecheck script holds no single `turbo run typecheck` to narrow',
    },
  ],
  [
    'runs the whole typecheck when the script names turbo another way',
    { files: ['libs/spout/src/pour.ts'], script: 'turbo typecheck' },
    {
      kind: 'whole',
      reason: 'the typecheck script holds no single `turbo run typecheck` to narrow',
    },
  ],
])('it %s', (_title, row, expected) => {
  const { files = [], ...overrides } = row;

  const input: TypecheckPlanInput = {
    branchFiles: { kind: 'read', files },
    script: 'tsrs --fast --noEmit && turbo run typecheck --concurrency=2 -- --checkers 2',
    scope: {
      kind: 'turbo',
      packages: [
        { name: '@kettle/spout', path: 'libs/spout' },
        { name: '@kettle/lid', path: 'apps/lid' },
        { name: '@kettle/lid-hinge', path: 'apps/lid/hinge' },
      ],
    },
    globalDependencies: [
      'tsconfig.base.json',
      'apps/lid/src/brew.d.ts',
      './config/*.yaml',
      '!config/local.yaml',
    ],
    ...overrides,
  };

  expect(pickTypecheckPlan(input)).toStrictEqual(expected);
});
