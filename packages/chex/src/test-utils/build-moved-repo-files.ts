interface MovedRepoFiles extends Readonly<Record<string, string>> {
  readonly '.github/workflows/pr.yml': string;
  readonly '.github/workflows/main.yml': string;
  readonly '.github/ci.yml': string;
  readonly 'package.json': string;
  readonly 'lefthook.yml': string;
}

const checksCall = 'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1';

// The files of a repo that has moved to the two-workflow CI and follows every rule of
// `chex workflows`.
export function buildMovedRepoFiles(): MovedRepoFiles {
  return {
    '.github/workflows/pr.yml': [
      'name: PR',
      'on:',
      '  pull_request:',
      'concurrency:',
      `  group: pr-\${{ github.ref }}`,
      '  cancel-in-progress: true',
      'jobs:',
      '  checks:',
      `    uses: ${checksCall}`,
      '  pr:',
      '    needs: [checks]',
      '    if: always()',
      '    uses: zgeoff/tools/.github/workflows/pr-gate.yml@3f2a9c1',
      '    with:',
      `      needs: \${{ toJSON(needs) }}`,
      '',
    ].join('\n'),
    '.github/workflows/main.yml': [
      'name: Main',
      'on:',
      '  push:',
      '    branches: [main]',
      '  workflow_dispatch:',
      'concurrency:',
      `  group: \${{ github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id) }}`,
      '  cancel-in-progress: false',
      'jobs:',
      '  pick-tests:',
      '    uses: zgeoff/tools/.github/workflows/pick-tests.yml@3f2a9c1',
      '  checks:',
      `    uses: ${checksCall}`,
      '  e2e:',
      '    needs: [pick-tests, checks]',
      '    runs-on: ubuntu-latest',
      '    timeout-minutes: 30',
      '    steps:',
      '      - run: bun run test:e2e',
      '  release:',
      '    needs: [pick-tests, checks, e2e]',
      `    if: \${{ !cancelled() && github.event_name == 'push' && !contains(needs.*.result, 'failure') && !contains(needs.*.result, 'cancelled') }}`,
      '    environment: release',
      '    runs-on: ubuntu-latest',
      '    timeout-minutes: 10',
      '    steps:',
      '      - run: bun run deploy',
      '',
    ].join('\n'),
    '.github/ci.yml': 'slow-tests:\n  e2e:\n    run-when-changed: [src/**]\n',
    'package.json': JSON.stringify({
      scripts: { typecheck: 'tsgo', test: 'bun test', deploy: 'x' },
    }),
    'lefthook.yml': 'pre-push:\n  jobs:\n    - name: types\n      run: bun run typecheck\n',
  };
}
