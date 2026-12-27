import { isBuiltin } from 'node:module';
import { dirname, join, normalize } from 'node:path';

// The scripts each reusable workflow's steps run.
export const stepScriptSets = {
  'bun-checks': [
    'scripts/src/bun-checks/run-shell-check.ts',
    'scripts/src/bun-checks/run-actionlint-check.ts',
    'scripts/src/ci/run-pinned-tool-step.ts',
    'scripts/src/ci/run-package-scripts.ts',
    'scripts/src/ci/collect-failed-jobs.ts',
  ],
  'breaking-change': ['scripts/src/breaking-change/compare-api.ts'],
  checks: [
    'scripts/src/checks/write-ci-plan.ts',
    'scripts/src/checks/run-gitleaks-scan.ts',
    'scripts/src/checks/write-check-results.ts',
    'scripts/src/checks/run-check-tool-setup.ts',
    'scripts/src/checks/run-docs-checks.ts',
    'scripts/src/checks/run-audit.ts',
    'scripts/src/ci/run-package-scripts.ts',
    'scripts/src/bun-checks/run-shell-check.ts',
    'scripts/src/bun-checks/run-actionlint-check.ts',
  ],
  'pr-gate': [
    'scripts/src/pr-gate/read-needs.ts',
    'scripts/src/pr-gate/post-findings.ts',
    'scripts/src/pr-gate/tick-docs-box.ts',
    'scripts/src/pr-gate/warn-slow-run.ts',
    'scripts/src/pr-gate/decide.ts',
  ],
  'paths-changed': ['scripts/src/paths-changed/run-changed-files-step.ts'],
  'pick-tests': ['scripts/src/pick-tests/pick-slow-tests.ts'],
  'repo-sync': [
    'scripts/src/repo-sync/write-sync-ref.ts',
    'scripts/src/repo-sync/write-sync-entries.ts',
    'scripts/src/repo-sync/sync-entries.ts',
    'scripts/src/repo-sync/write-sync-alarm.ts',
  ],
  'repo-sync-guard': ['scripts/src/repo-sync/hold-hand-pushed-sync.ts'],
  'audit-fix': [
    'scripts/src/audit-fix/fix-advisories.ts',
    'scripts/src/audit-fix/commit-audit-fix.ts',
    'scripts/src/audit-fix/open-audit-fix-pull-request.ts',
  ],
  'pr-body-check': [
    'scripts/src/pr-checks/check-pr-body.sh',
    'scripts/src/pr-checks/write-pr-gate-call.ts',
    'scripts/src/pr-checks/tick-chex-box.sh',
  ],
  'pr-title-check': ['scripts/src/pr-checks/lint-pr-title.sh'],
  'npm-publish': ['scripts/src/release/publish-npm-tarballs.sh'],
  'release-assets': ['scripts/src/release/attach-release-assets.sh'],
  release: [
    'scripts/src/merge-release-prs.sh',
    'scripts/src/release/run-pick-release-tag-mode.ts',
    'scripts/src/release/run-sync-release-pr.ts',
    'scripts/src/release/run-release-outputs-step.ts',
  ],
} as const satisfies Record<string, readonly string[]>;

export type StepScriptSet = keyof typeof stepScriptSets;

export async function readStepScriptPaths(
  entries: readonly string[],
  readFile: (path: string) => Promise<string | null>,
): Promise<string[]> {
  const paths = new Set(entries);

  // Older pins may lack a current entry. Follow each commit's own imports where it exists.
  for (const path of paths) {
    const text = await readFile(path);

    if (text !== null) {
      for (const imported of collectImportedPaths(path, text)) {
        paths.add(imported);
      }
    }
  }

  return [...paths];
}

const transpiler = new Bun.Transpiler({ loader: 'ts' });

// A caller's runner installs no package for the downloaded files, so a package import would fail
// only when the step runs.
function collectImportedPaths(path: string, text: string): string[] {
  if (!path.endsWith('.ts') && !path.endsWith('.js')) {
    return [];
  }

  // The transpiler rejects the shebang line that starts a bin's entry file.
  const source = text.replace(/^#!.*/u, '');

  return transpiler.scanImports(source).flatMap((imported) => {
    if (isBuiltin(imported.path)) {
      return [];
    }

    if (!imported.path.startsWith('.')) {
      throw new Error(
        `${path} imports the package ${imported.path}, which a downloaded step script cannot install`,
      );
    }

    return [normalize(join(dirname(path), imported.path))];
  });
}
