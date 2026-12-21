import { expect, test } from 'bun:test';
import { collectBuildScriptFaults } from './collect-build-script-faults.ts';

function setupTest() {
  const scripts = {
    prepare: 'lefthook install --force || true',
    postinstall: '[ -n "$CI" ] || bun run build:agent-hooks',
    build: "bun run --filter '*' build",
    'build:rig': 'bash scripts/src/build/build-if-missing.sh packages/rig @zgeoff/rig',
    'build:agent-hooks':
      'bash scripts/src/build/build-if-missing.sh packages/agent-hooks @zgeoff/agent-hooks',
    typecheck:
      "chex ci-only typecheck -- bun run build && bun run --filter '*' typecheck && tsrs --fast -p .",
    'lint:full':
      'bun run build && TSRS_FAST=1 oxlint --type-aware --type-check --report-unused-disable-directives-severity error',
    lint: 'bun run build:rig && chex ci-only lint -- oxlint',
    'lint:fix': 'bun run build:rig && oxlint --fix',
    test: 'bun run build:rig && bun sweep.ts && rig unit',
    'test:related': 'bun run build:rig && bun sweep.ts && rig related',
    'test:browser': 'bun run build:rig && bun sweep.ts && rig browser',
    'test:e2e': 'bun run build:rig && bun sweep.ts && rig e2e',
    'test:host': 'bun run build:rig && bun sweep.ts && rig host',
  };

  const lefthook = {
    'pre-commit': {
      jobs: [
        {
          name: 'oxlint --fix',
          run: 'bun run --silent build:rig && bunx oxlint --fix --no-error-on-unmatched-pattern {staged_files}',
        },
      ],
    },
    'pre-push': { jobs: [{ name: 'build-packages', run: 'bun run --silent build' }] },
  };

  return { scripts, lefthook };
}

test('it passes sources whose scripts and hooks build first', () => {
  const ctx = setupTest();

  expect(
    collectBuildScriptFaults({ manifest: { scripts: ctx.scripts }, lefthook: ctx.lefthook }),
  ).toStrictEqual([]);
});

test('it names a prepare that builds a package', () => {
  const ctx = setupTest();
  const scripts = { ...ctx.scripts, prepare: 'lefthook install --force || true; bun run build' };

  expect(collectBuildScriptFaults({ manifest: { scripts }, lefthook: ctx.lefthook })).toStrictEqual(
    [
      'prepare runs a build (lefthook install --force || true; bun run build); bun install must build no package, so remove it',
    ],
  );
});

test('it names a lint script whose build runs no linter', () => {
  const ctx = setupTest();
  const scripts = { ...ctx.scripts, lint: 'bun run build:rig && true' };

  expect(collectBuildScriptFaults({ manifest: { scripts }, lefthook: ctx.lefthook })).toStrictEqual(
    [
      'the lint script must run `bun run build:rig` first and end with `chex ci-only lint -- oxlint`, because it reads built packages',
    ],
  );
});

test('it names a test script that runs no build', () => {
  const ctx = setupTest();
  const scripts = { ...ctx.scripts, 'test:e2e': 'bun sweep.ts && rig e2e' };

  expect(collectBuildScriptFaults({ manifest: { scripts }, lefthook: ctx.lefthook })).toStrictEqual(
    [
      'the test:e2e script must run `bun run build:rig` first and end with `rig e2e`, because it reads built packages',
    ],
  );
});

test('it names a pre-commit oxlint job that does not build rig first', () => {
  const ctx = setupTest();

  const lefthook = {
    ...ctx.lefthook,
    'pre-commit': { jobs: [{ name: 'oxlint --fix', run: 'bunx oxlint --fix {staged_files}' }] },
  };

  expect(collectBuildScriptFaults({ manifest: { scripts: ctx.scripts }, lefthook })).toStrictEqual([
    "the pre-commit oxlint job must run `bun run --silent build:rig && bunx oxlint --fix --no-error-on-unmatched-pattern {staged_files}`, because oxlint loads rig's dist/",
  ]);
});

test('it names a pre-push hook that builds no package', () => {
  const ctx = setupTest();
  const lefthook = { ...ctx.lefthook, 'pre-push': { jobs: [] } };

  expect(collectBuildScriptFaults({ manifest: { scripts: ctx.scripts }, lefthook })).toStrictEqual([
    "the pre-push hook must hold a job that runs `bun run --silent build`, because the baseline's type-aware lint loads built packages",
  ]);
});

test('it names a lint script whose last command only starts like the linter', () => {
  const ctx = setupTest();
  const scripts = { ...ctx.scripts, lint: 'bun run build:rig && oxlint --version' };

  expect(collectBuildScriptFaults({ manifest: { scripts }, lefthook: ctx.lefthook })).toStrictEqual(
    [
      'the lint script must run `bun run build:rig` first and end with `chex ci-only lint -- oxlint`, because it reads built packages',
    ],
  );
});

test('it names a postinstall that builds no agent-hooks', () => {
  const ctx = setupTest();
  const scripts = { ...ctx.scripts, postinstall: 'true' };

  expect(collectBuildScriptFaults({ manifest: { scripts }, lefthook: ctx.lefthook })).toStrictEqual(
    [
      'the postinstall script must be `[ -n "$CI" ] || bun run build:agent-hooks`, because the hook stub loads its dist/',
    ],
  );
});

test('it names a pre-commit oxlint job that only prints the linter version', () => {
  const ctx = setupTest();

  const lefthook = {
    ...ctx.lefthook,
    'pre-commit': {
      jobs: [{ name: 'oxlint --fix', run: 'bun run --silent build:rig && bunx oxlint --version' }],
    },
  };

  expect(collectBuildScriptFaults({ manifest: { scripts: ctx.scripts }, lefthook })).toStrictEqual([
    "the pre-commit oxlint job must run `bun run --silent build:rig && bunx oxlint --fix --no-error-on-unmatched-pattern {staged_files}`, because oxlint loads rig's dist/",
  ]);
});

test('it names a build:rig script that builds nothing', () => {
  const ctx = setupTest();

  expect(
    collectBuildScriptFaults({
      manifest: { scripts: { ...ctx.scripts, 'build:rig': 'true' } },
      lefthook: ctx.lefthook,
    }),
  ).toStrictEqual([
    'the build:rig script must be `bash scripts/src/build/build-if-missing.sh packages/rig @zgeoff/rig`, because the scripts that run it read what it builds',
  ]);
});
