import { buildMovedRepoFiles } from './build-moved-repo-files.ts';

// The pr.yml of a moved repo with the job added as `build`, which the `pr` job needs.
export function buildPRWorkflow(job: string): string {
  const text = buildMovedRepoFiles()['.github/workflows/pr.yml'];

  return text
    .replace('needs: [checks]', 'needs: [checks, build]')
    .replace('  pr:\n', `${job}\n    timeout-minutes: 5\n  pr:\n`);
}
