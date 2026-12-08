import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createGitCommit, readGitEnv, runGit } from '@zgeoff/testing/git';
import { runProgram } from '../program/run-program.ts';
import { buildAssetsCallerFiles } from '../test-utils/build-assets-caller-files.ts';
import { buildMovedRepoFiles } from '../test-utils/build-moved-repo-files.ts';
import { buildPRWorkflow } from '../test-utils/build-pr-workflow.ts';
import { runWorkflowsCheck } from './run-workflows-check.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('moved-repo-findings-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);

  await runGit(directory, env, ['init', '--quiet']);

  return {
    commit: (files: Readonly<Record<string, string>>) => createGitCommit(directory, env, files),
    addOrigin: (url: string) => runGit(directory, env, ['remote', 'add', 'origin', url]),
    runCheck: (profile: 'public' | 'private' | undefined) =>
      runWorkflowsCheck({ cwd: directory, env, paths: [], profile, runProgram }),
  };
}

test('it passes a moved repo that follows the rules', async () => {
  const ctx = await setupTest();

  await ctx.commit(buildMovedRepoFiles());

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  [
    'runs-on: macos-latest',
    '  build:\n    runs-on: macos-latest',
    /job build runs on macos-latest/u,
  ],
  [
    'runs-on: ubuntu-24.04-arm',
    '  build:\n    runs-on: ubuntu-24.04-arm',
    /job build runs on ubuntu-24\.04-arm/u,
  ],
  ['a runner group', '  build:\n    runs-on: { group: big }', /job build runs on a runner group/u],
  [
    'a matrix that selects macos-latest',
    `  build:\n    runs-on: \${{ matrix.os }}\n    strategy:\n      matrix:\n        os: [ubuntu-latest, macos-latest]\n    steps:\n      - run: bun run lint`,
    /job build runs on macos-latest/u,
  ],
  [
    'a matrix include that selects windows-latest',
    `  build:\n    runs-on: \${{ matrix.os }}\n    strategy:\n      matrix:\n        os: [ubuntu-latest]\n        include:\n          - os: windows-latest\n    steps:\n      - run: bun run lint`,
    /job build runs on windows-latest/u,
  ],
  [
    'a /dev/kvm step',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: sudo chmod 666 /dev/kvm',
    /job build uses \/dev\/kvm/u,
  ],
  [
    'a qemu step',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: qemu-system-x86_64 -M q35',
    /job build runs qemu-system-x86_64/u,
  ],
  [
    'a zpool step',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: zpool create tank sda',
    /job build runs zpool/u,
  ],
  [
    'a sudo systemctl step',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: sudo systemctl start postgresql',
    /job build runs systemctl/u,
  ],
  [
    'a docker build step',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: docker build -t app .',
    /job build builds an image or binary with docker build/u,
  ],
  [
    'a sudo docker build step',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: sudo docker build -t app .',
    /job build builds an image or binary with docker build/u,
  ],
  [
    'docker/build-push-action',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: docker/build-push-action@v6',
    /job build builds an image or binary with docker\/build-push-action/u,
  ],
  [
    'a matrix of test lanes',
    '  build:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        lane: [e2e, host]\n    steps:\n      - run: bun run test:e2e',
    /job build is a matrix whose entries run test lanes/u,
  ],
])('it fails main-only-job-in-pr for a PR job with %s', async (_title, job, message) => {
  const ctx = await setupTest();

  const pattern = new RegExp(`^main-only-job-in-pr: ${message.source}`, 'u');

  await ctx.commit({ ...buildMovedRepoFiles(), '.github/workflows/pr.yml': buildPRWorkflow(job) });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({ message: expect.stringMatching(pattern) }),
  ]);
});

test.each([
  [
    'runs a test script',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: bun run lint',
  ],
  [
    'runs a matrix of ubuntu runners',
    `  build:\n    runs-on: \${{ matrix.os }}\n    strategy:\n      matrix:\n        os: [ubuntu-latest, ubuntu-24.04]\n    steps:\n      - run: bun run lint`,
  ],
  [
    'only prints a KVM path',
    '  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo /dev/kvm',
  ],
])('it passes a PR job on ubuntu-latest that %s', async (_title, job) => {
  const ctx = await setupTest();

  await ctx.commit({ ...buildMovedRepoFiles(), '.github/workflows/pr.yml': buildPRWorkflow(job) });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  [
    'it has no checks job',
    '  checks:\n    uses: zgeoff/tools/.github/workflows/checks.yml@3f2a9c1\n',
    '',
    /^pr-gate-missing: no job `checks` calls checks\.yml/u,
  ],
  [
    'the checks job calls a checks.yml of another repo',
    'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
    'acme/ci/.github/workflows/checks.yml@3f2a9c1',
    /^pr-gate-missing: no job `checks` calls checks\.yml/u,
  ],
  [
    'it has no pr job',
    '  pr:\n    needs: [checks]',
    '  gate:\n    needs: [checks]',
    /^pr-gate-missing: no job `pr` calls pr-gate\.yml/u,
  ],
  [
    'the pr job calls a pr-gate.yml of another repo',
    'zgeoff/tools/.github/workflows/pr-gate.yml@3f2a9c1',
    'acme/ci/.github/workflows/pr-gate.yml@3f2a9c1',
    /^pr-gate-missing: no job `pr` calls pr-gate\.yml/u,
  ],
  [
    'the pr job needs nothing',
    'needs: [checks]',
    'needs: []',
    /^pr-gate-missing: job `pr` does not need checks/u,
  ],
  [
    'the pr job lacks if: always()',
    '    if: always()\n',
    '',
    /^pr-gate-missing: job `pr` has no `if: always\(\)` alone/u,
  ],
  [
    'the pr job adds success() to if: always()',
    'if: always()',
    'if: always() && success()',
    /^pr-gate-missing: job `pr` has no `if: always\(\)` alone/u,
  ],
  [
    'the pr job passes no needs',
    `needs: \${{ toJSON(needs) }}`,
    'needs: none',
    /^pr-gate-missing: job `pr` does not pass `needs: \$\{\{ toJSON\(needs\) \}\}`/u,
  ],
  [
    'the pr job passes toJSON(needs) as a literal string',
    `needs: \${{ toJSON(needs) }}`,
    'needs: toJSON(needs)',
    /^pr-gate-missing: job `pr` does not pass `needs: \$\{\{ toJSON\(needs\) \}\}`/u,
  ],
])('it fails pr-gate-missing when %s', async (_title, from, to, message) => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(from, to),
  });

  expect(ctx.runCheck(undefined)).toContainEqual(
    expect.objectContaining({ message: expect.stringMatching(message) }),
  );
});

test('it passes a pr job that writes its condition and needs as expressions', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml']
      .replace('if: always()', `if: \${{ always() }}`)
      .replace('toJSON(needs)', 'toJSON( needs )'),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  [
    'the group is not the shared expression',
    `group: \${{ github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id) }}`,
    `group: main-\${{ github.ref }}`,
    /^main-run-concurrency: the group is not the shared expression/u,
  ],
  [
    'the group is the shared expression as plain text',
    `group: \${{ github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id) }}`,
    `group: "github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id)"`,
    /^main-run-concurrency: the group is not the shared expression/u,
  ],
  [
    'cancel-in-progress is true',
    'cancel-in-progress: false',
    'cancel-in-progress: true',
    /^main-run-concurrency: cancel-in-progress is not false/u,
  ],
  [
    'cancel-in-progress is an expression',
    'cancel-in-progress: false',
    `cancel-in-progress: \${{ github.event_name != 'push' }}`,
    /^main-run-concurrency: cancel-in-progress is not false/u,
  ],
  [
    'queue: max is set',
    'cancel-in-progress: false',
    'cancel-in-progress: false\n  queue: max',
    /^main-run-concurrency: queue: max is set/u,
  ],
  [
    'it has no concurrency',
    `concurrency:\n  group: \${{ github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id) }}\n  cancel-in-progress: false\n`,
    '',
    /^main-run-concurrency: the group is not the shared expression/u,
  ],
  [
    'the release job cancels in progress',
    '    environment: release\n',
    '    environment: release\n    concurrency:\n      group: release\n      cancel-in-progress: true\n',
    /^main-run-concurrency: job release sets a cancel-in-progress that is not false/u,
  ],
])('it fails main-run-concurrency when %s', async (_title, from, to, message) => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(from, to),
  });

  expect(ctx.runCheck(undefined)).toContainEqual(
    expect.objectContaining({ message: expect.stringMatching(message) }),
  );
});

test('it passes a release job that queues with queue: max and never cancels', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(
      '    environment: release\n',
      '    environment: release\n    concurrency:\n      group: release\n      queue: max\n',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  [
    'the workflow is not named Main',
    'name: Main',
    'name: Main run',
    /^main-run-shape: the workflow is not named `Main`/u,
  ],
  [
    'no job calls checks.yml',
    '  checks:\n    uses: zgeoff/tools/.github/workflows/checks.yml@3f2a9c1\n',
    '',
    /^main-run-shape: no job calls checks\.yml/u,
  ],
  [
    'no job calls pick-tests.yml',
    '  pick-tests:\n    uses: zgeoff/tools/.github/workflows/pick-tests.yml@3f2a9c1\n',
    '',
    /^main-run-shape: no job calls pick-tests\.yml/u,
  ],
  [
    'the pick-tests job calls a pick-tests.yml of another repo',
    'zgeoff/tools/.github/workflows/pick-tests.yml@3f2a9c1',
    'acme/ci/.github/workflows/pick-tests.yml@3f2a9c1',
    /^main-run-shape: no job calls pick-tests\.yml/u,
  ],
  [
    'a slow test does not need pick-tests',
    'needs: [pick-tests, checks]\n    runs-on',
    'needs: [checks]\n    runs-on',
    /^main-run-shape: slow test e2e does not need pick-tests/u,
  ],
  [
    'a slow test reaches pick-tests and checks only through another job',
    '  e2e:\n    needs: [pick-tests, checks]\n    runs-on',
    '  mid:\n    needs: [pick-tests, checks]\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n  e2e:\n    needs: [mid]\n    runs-on',
    /^main-run-shape: slow test e2e does not need checks and pick-tests/u,
  ],
  [
    'a slow test builds an image',
    '      - run: bun run test:e2e',
    '      - run: docker build -t app .',
    /^main-run-shape: job e2e builds what ships, with docker build/u,
  ],
  [
    'a slow test builds a release binary',
    '      - run: bun run test:e2e',
    '      - run: cargo build --release',
    /^main-run-shape: job e2e builds what ships, with cargo build --release/u,
  ],
])('it fails main-run-shape when %s', async (_title, from, to, message) => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(from, to),
  });

  expect(ctx.runCheck(undefined)).toContainEqual(
    expect.objectContaining({ message: expect.stringMatching(message) }),
  );
});

test('it fails main-run-shape for a main run with no pick-tests call and no slow tests', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/ci.yml': 'scripts: [typecheck]\n',
    '.github/workflows/main.yml': [
      'name: Main',
      'on:',
      '  push:',
      '    branches: [main]',
      'concurrency:',
      `  group: \${{ github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id) }}`,
      '  cancel-in-progress: false',
      'jobs:',
      '  checks:',
      '    uses: zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
      '',
    ].join('\n'),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^main-run-shape: no job calls pick-tests\.yml/u),
    }),
  ]);
});

test.each([
  [
    'a slow test has no entry',
    'slow-tests:\n  other: always\n',
    /^main-run-shape: slow test e2e has no entry in slow-tests/u,
  ],
  [
    'an entry names no job',
    'slow-tests:\n  e2e: always\n  other: daily\n',
    /^main-run-shape: the slow-tests entry "other" names no job/u,
  ],
  ['ci.yml is invalid', 'scripts: 5\n', /^main-run-shape: \.github\/ci\.yml is invalid/u],
])('it fails main-run-shape when %s', async (_title, ciText, message) => {
  const ctx = await setupTest();

  await ctx.commit({ ...buildMovedRepoFiles(), '.github/ci.yml': ciText });

  expect(ctx.runCheck(undefined)).toContainEqual(
    expect.objectContaining({ message: expect.stringMatching(message) }),
  );
});

test('it reports a main-run-shape fault in ci.yml at the path of ci.yml', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/ci.yml': 'slow-tests:\n  e2e: always\n  other: daily\n',
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    {
      path: '.github/ci.yml',
      line: 3,
      message:
        'main-run-shape: the slow-tests entry "other" names no job of main.yml; add the job or remove the entry',
    },
  ]);
});

test.each([
  [
    'a release job has no push-only condition',
    `    if: \${{ !cancelled() && github.event_name == 'push' && !contains(needs.*.result, 'failure') && !contains(needs.*.result, 'cancelled') }}\n`,
    '',
  ],
  [
    'a release job also runs on a dispatch',
    "!cancelled() && github.event_name == 'push' &&",
    "!cancelled() && (github.event_name == 'push' || github.event_name == 'workflow_dispatch') &&",
  ],
  [
    'a release job tests for a failure spelled with a space',
    "!contains(needs.*.result, 'failure')",
    "!contains(needs.*.result, 'fail ure')",
  ],
  ['a release job runs after a failed check', " && !contains(needs.*.result, 'failure')", ''],
  ['a release job runs after a cancelled check', " && !contains(needs.*.result, 'cancelled')", ''],
  ['a release job can run while the run is cancelled', '!cancelled() && ', 'always() && '],
])('it fails release-shape when %s', async (_title, from, to) => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(from, to),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^release-shape: job release releases without the condition of a release/u,
      ),
    }),
  ]);
});

test('it fails release-shape for a release job that calls a shared workflow with no condition', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();
  const main = files['.github/workflows/main.yml'];

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': `${main.slice(0, main.indexOf('  release:'))}  release:\n    needs: [pick-tests, checks, e2e]\n    uses: zgeoff/tools/.github/workflows/release-please.yml@3f2a9c1\n`,
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^release-shape: job release releases without the condition of a release/u,
      ),
    }),
  ]);
});

test('it fails release-shape when release does not need a test job', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(
      'needs: [pick-tests, checks, e2e]',
      'needs: [pick-tests, checks]',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^release-shape: job release does not need e2e/u),
    }),
  ]);
});

test('it fails release-shape for the release environment in a workflow other than main.yml', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/deploy.yml':
      'on: workflow_dispatch\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    environment: release\n    concurrency:\n      group: d\n      cancel-in-progress: false\n    steps:\n      - run: bun run deploy\n',
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^release-shape: job deploy uses the release environment outside main\.yml/u,
      ),
    }),
  ]);
});

test.each([
  [
    'a dispatch arm',
    `\${{ !cancelled() && needs.build-assets.result == 'success' && (github.event_name == 'workflow_dispatch' || (github.event_name == 'push' && needs.release.result == 'success')) }}`,
  ],
  [
    'only an and',
    `\${{ !cancelled() && needs.build-assets.result == 'success' && needs.release.result == 'success' }}`,
  ],
])('it passes a caller of release-assets.yml with %s', async (_title, condition) => {
  const ctx = await setupTest();

  await ctx.commit(
    buildAssetsCallerFiles(condition, 'zgeoff/tools/.github/workflows/release-assets.yml@3f2a9c1'),
  );

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  ['another workflow', 'zgeoff/tools/.github/workflows/other.yml@3f2a9c1'],
  ['a local copy of release-assets.yml', './.github/workflows/release-assets.yml'],
])(
  'it fails main-run-shape and release-shape for a dispatch arm that calls %s',
  async (_title, uses) => {
    const ctx = await setupTest();

    await ctx.commit(
      buildAssetsCallerFiles(
        `\${{ !cancelled() && (github.event_name == 'workflow_dispatch' || needs.release.result == 'success') }}`,
        uses,
      ),
    );

    expect(ctx.runCheck(undefined)).toStrictEqual([
      expect.objectContaining({
        message: expect.stringMatching(/^main-run-shape: slow test assets does not need checks/u),
      }),
      expect.objectContaining({
        message: expect.stringMatching(/^main-run-shape: slow test assets has no entry/u),
      }),
      expect.objectContaining({
        message: expect.stringMatching(/^release-shape: job release does not need assets/u),
      }),
    ]);
  },
);

test('it passes a caller of npm-publish.yml that runs after a failed release', async () => {
  const ctx = await setupTest();

  await ctx.commit(
    buildAssetsCallerFiles(
      `\${{ always() }}`,
      'zgeoff/tools/.github/workflows/npm-publish.yml@3f2a9c1',
    ),
  );

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test('it fails release-shape for a job that needs only a caller of release-assets.yml', async () => {
  const ctx = await setupTest();

  const files = buildAssetsCallerFiles(
    `\${{ !cancelled() && (github.event_name == 'workflow_dispatch' || needs.release.result == 'success') }}`,
    'zgeoff/tools/.github/workflows/release-assets.yml@3f2a9c1',
  );

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': `${files['.github/workflows/main.yml']}  smoke:\n    needs: [assets]\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: bun run smoke\n`,
  });

  expect(ctx.runCheck(undefined)).toContainEqual(
    expect.objectContaining({
      message: expect.stringMatching(/^release-shape: job release does not need smoke/u),
    }),
  );
});

test.each([
  ['a fixed tag', 'v1.0.0'],
  ['an expression of the push', `\${{ github.ref_name }}`],
])(
  'it fails release-shape for a caller of release-assets.yml with %s as its tag',
  async (_title, tag) => {
    const ctx = await setupTest();

    await ctx.commit(
      buildAssetsCallerFiles(
        `\${{ always() }}`,
        'zgeoff/tools/.github/workflows/release-assets.yml@3f2a9c1',
        tag,
      ),
    );

    expect(ctx.runCheck(undefined)).toStrictEqual([
      expect.objectContaining({
        message: expect.stringMatching(/^release-shape: job assets sets `tag` to more than/u),
      }),
    ]);
  },
);

test('it passes the shared release workflows of tools', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.addOrigin('https://github.com/zgeoff/tools.git');

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
      './.github/workflows/checks.yml',
    ),
    '.github/workflows/npm-publish.yml':
      'on: workflow_call\njobs:\n  publish:\n    runs-on: ubuntu-latest\n    timeout-minutes: 15\n    environment: release\n    steps:\n      - run: npm publish tarball.tgz --provenance\n',
    '.github/workflows/deploy-pages.yml':
      'on: workflow_call\njobs:\n  pages:\n    runs-on: ubuntu-latest\n    timeout-minutes: 15\n    environment: release\n    steps:\n      - run: bun publish\n',
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test('it fails publish-outside-release for a test job in the main run of tools', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.addOrigin('git@github.com:zgeoff/tools.git');

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
      './.github/workflows/checks.yml',
    ),
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(
      '      - run: bun run test:e2e',
      '      - run: npm publish',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^publish-outside-release: job e2e publishes with npm publish/u,
      ),
    }),
  ]);
});

test.each([
  [
    'on.pull_request.paths',
    '  pull_request:\n',
    '  pull_request:\n    paths: [src/**]\n',
    /^path-filter: on\.pull_request\.paths filters the workflow by files/u,
  ],
  [
    'a changed-files action',
    '  pr:\n    needs: [checks]',
    '  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: dorny/paths-filter@v3\n  pr:\n    needs: [checks, scope]',
    /^path-filter: job scope skips on its files with dorny\/paths-filter/u,
  ],
  [
    'a github-script step that lists the files of the pull request',
    '  pr:\n    needs: [checks]',
    '  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/github-script@v7\n        with:\n          script: return github.rest.pulls.listFiles(context.issue)\n  pr:\n    needs: [checks, scope]',
    /^path-filter: job scope skips on its files with actions\/github-script/u,
  ],
  [
    'a github-script step that lists the files of the pull request through its REST route',
    '  pr:\n    needs: [checks]',
    "  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/github-script@v7\n        with:\n          script: return github.paginate('GET /repos/{owner}/{repo}/pulls/{pull_number}/files', context.issue)\n  pr:\n    needs: [checks, scope]",
    /^path-filter: job scope skips on its files with actions\/github-script/u,
  ],
  [
    'a git diff --name-only redirected to a file',
    '  pr:\n    needs: [checks]',
    '  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: git diff --name-only origin/main > changed.txt\n  pr:\n    needs: [checks, scope]',
    /^path-filter: job scope skips on its files with git diff --name-only/u,
  ],
  [
    'a git diff --name-only in a command substitution',
    '  pr:\n    needs: [checks]',
    '  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: echo "files=$(git diff --name-only origin/main)" >> "$GITHUB_OUTPUT"\n  pr:\n    needs: [checks, scope]',
    /^path-filter: job scope skips on its files with git diff --name-only/u,
  ],
])('it fails path-filter for %s', async (_title, from, to, message) => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(from, to),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({ message: expect.stringMatching(message) }),
  ]);
});

test('it fails path-filter for on.push.paths-ignore in main.yml', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(
      '    branches: [main]\n',
      '    branches: [main]\n    paths-ignore: [docs/**]\n',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^path-filter: on\.push\.paths-ignore filters the workflow by files/u,
      ),
    }),
  ]);
});

test.each([
  [
    'calls paths-changed.yml',
    '  scope:\n    uses: zgeoff/tools/.github/workflows/paths-changed.yml@3f2a9c1\n  pr:\n    needs: [checks, scope]',
  ],
  [
    'only prints the changed files',
    '  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: git diff --name-only origin/main\n  pr:\n    needs: [checks, scope]',
  ],
  [
    'posts a comment with github-script',
    '  scope:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/github-script@v7\n        with:\n          script: return github.rest.issues.createComment(context.issue)\n  pr:\n    needs: [checks, scope]',
  ],
])('it passes a PR job that %s', async (_title, to) => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      '  pr:\n    needs: [checks]',
      to,
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  [
    'npm publish',
    '      - run: npm publish',
    /^publish-outside-release: job e2e publishes with npm publish/u,
  ],
  ['bun publish', '      - run: bun publish', /with bun publish/u],
  ['pnpm publish', '      - run: pnpm publish', /with pnpm publish/u],
  ['sudo npm publish', '      - run: sudo npm publish', /with npm publish/u],
  [
    'changeset publish through bunx',
    '      - run: bunx changeset publish',
    /with changeset publish/u,
  ],
])(
  'it fails publish-outside-release for a test job that runs %s',
  async (_title, step, message) => {
    const ctx = await setupTest();

    const files = buildMovedRepoFiles();

    await ctx.commit({
      ...files,
      '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(
        '      - run: bun run test:e2e',
        `      - run: bun run test:e2e\n${step}`,
      ),
    });

    expect(ctx.runCheck(undefined)).toStrictEqual([
      expect.objectContaining({ message: expect.stringMatching(message) }),
    ]);
  },
);

test('it passes a test job that only prints the words npm publish', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/main.yml': files['.github/workflows/main.yml'].replace(
      '      - run: bun run test:e2e',
      '      - run: bun run test:e2e\n      - run: echo npm publish',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test('it fails publish-outside-release for a PR job that calls npm-publish.yml', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      '  pr:\n    needs: [checks]',
      '  ship:\n    uses: zgeoff/tools/.github/workflows/npm-publish.yml@3f2a9c1\n  pr:\n    needs: [checks, ship]',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^publish-outside-release: job ship publishes with npm-publish\.yml/u,
      ),
    }),
  ]);
});

test.each([['always()'], ['Always()'], ["ALWAYS() && needs.release.result == 'Failure'"]])(
  'it passes a call to npm-publish.yml after release with the condition %s, since its job runs in the release environment',
  async (condition) => {
    const ctx = await setupTest();

    const files = buildMovedRepoFiles();

    await ctx.commit({
      ...files,
      '.github/workflows/main.yml': `${files['.github/workflows/main.yml']}  publish:\n    needs: [release]\n    if: \${{ ${condition} }}\n    uses: zgeoff/tools/.github/workflows/npm-publish.yml@3f2a9c1\n`,
    });

    expect(ctx.runCheck(undefined)).toStrictEqual([]);
  },
);

test.each([
  ['no condition', ''],
  ['a push condition', `    if: \${{ github.event_name == 'push' }}\n`],
  [
    'a condition that needs the release to succeed',
    `    if: \${{ always() && needs.release.result == 'success' }}\n`,
  ],
])(
  'it passes a publish in the release job and a call to npm-publish.yml after it with %s',
  async (_title, condition) => {
    const ctx = await setupTest();

    const files = buildMovedRepoFiles();

    await ctx.commit({
      ...files,
      '.github/workflows/main.yml': `${files['.github/workflows/main.yml'].replace('      - run: bun run deploy', '      - run: npm publish tarball.tgz')}  publish:\n    needs: [release]\n${condition}    uses: zgeoff/tools/.github/workflows/npm-publish.yml@3f2a9c1\n`,
    });

    expect(ctx.runCheck(undefined)).toStrictEqual([]);
  },
);

test('it applies no rule of a moved repo to a repo that has not moved', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml':
      'name: PR\non:\n  pull_request:\n    paths: [src/**]\nconcurrency:\n  group: c\n  cancel-in-progress: true\njobs:\n  checks:\n    uses: zgeoff/tools/.github/workflows/bun-checks.yml@3f2a9c1\n',
    '.github/workflows/main.yml':
      'name: Build\non:\n  push:\nconcurrency:\n  group: c\n  cancel-in-progress: true\njobs:\n  ship:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: npm publish\n',
  });

  expect(ctx.runCheck('public')).toStrictEqual([]);
});

test('it applies no rule of a moved repo to a repo that calls its own checks.yml', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.addOrigin('https://github.com/acme/widgets.git');

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
      './.github/workflows/checks.yml',
    ),
    '.github/workflows/main.yml':
      'name: Build\non:\n  push:\nconcurrency:\n  group: c\n  cancel-in-progress: true\njobs:\n  ship:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: npm publish\n',
  });

  expect(ctx.runCheck('public')).toStrictEqual([]);
});

test('it applies the rules of a moved repo to tools when it calls its own checks.yml', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.addOrigin('https://github.com/zgeoff/tools');

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
      './.github/workflows/checks.yml',
    ),
    '.github/workflows/main.yml':
      'name: Build\non:\n  push:\nconcurrency:\n  group: c\n  cancel-in-progress: true\njobs:\n  ship:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: npm publish\n',
  });

  expect(ctx.runCheck('public').map((finding) => finding.message.split(':')[0])).toContain(
    'publish-outside-release',
  );
});

test('it keeps the profile rule in a repo that has not moved', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    '.github/workflows/pr.yml':
      'name: PR\non:\n  pull_request:\nconcurrency:\n  group: c\n  cancel-in-progress: true\njobs:\n  mac:\n    runs-on: macos-latest\n    timeout-minutes: 5\n    steps:\n      - run: bun run test\n',
  });

  expect(ctx.runCheck('private')).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^job mac is a heavy check, because it runs on macos-latest/u),
    }),
  ]);
});

test('it skips the profile rule in a moved repo', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml': buildPRWorkflow('  build:\n    runs-on: macos-latest'),
  });

  expect(ctx.runCheck('private')).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^main-only-job-in-pr: job build runs on macos-latest/u),
    }),
  ]);
});

test('it turns off a rule for a job with a chex-allow comment that gives a reason', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml': buildPRWorkflow(
      '  # chex-allow main-only-job-in-pr: the macOS build is a 90 second smoke test\n  build:\n    runs-on: macos-latest',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test.each([
  ['a single-quoted key', "  'build':"],
  ['a double-quoted key', '  "build":'],
])('it turns off a rule with a trailing comment on %s', async (_title, key) => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml': buildPRWorkflow(
      `${key} # chex-allow main-only-job-in-pr: the macOS build is a 90 second smoke test\n    runs-on: macos-latest`,
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});

test('it keeps a rule on when the allow text sits inside a quoted job name', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml': buildPRWorkflow(
      '  build:\n    name: "# chex-allow main-only-job-in-pr: a smoke test"\n    runs-on: macos-latest',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^main-only-job-in-pr: job build runs on macos-latest/u),
    }),
  ]);
});

test('it keeps the rule and reports a chex-allow comment that gives no reason', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml': buildPRWorkflow(
      '  # chex-allow main-only-job-in-pr\n  build:\n    runs-on: macos-latest',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(
        /^chex-allow: the comment for main-only-job-in-pr gives no reason/u,
      ),
    }),
    expect.objectContaining({
      message: expect.stringMatching(/^main-only-job-in-pr: job build runs on macos-latest/u),
    }),
  ]);
});

test('it reports a chex-allow comment that names an unknown rule', async () => {
  const ctx = await setupTest();

  await ctx.commit({
    ...buildMovedRepoFiles(),
    '.github/workflows/pr.yml': buildPRWorkflow(
      '  # chex-allow no-such-rule: just because\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: bun run lint',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^chex-allow: "no-such-rule" is not a rule/u),
    }),
  ]);
});

test('it turns off a workflow-level rule with a comment above on:', async () => {
  const ctx = await setupTest();

  const files = buildMovedRepoFiles();

  await ctx.commit({
    ...files,
    '.github/workflows/pr.yml': files['.github/workflows/pr.yml'].replace(
      'on:\n  pull_request:\n',
      '# chex-allow path-filter: the docs folder never needs a PR run\non:\n  pull_request:\n    paths: [src/**]\n',
    ),
  });

  expect(ctx.runCheck(undefined)).toStrictEqual([]);
});
