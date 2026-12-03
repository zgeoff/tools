import { findMember } from './find-member.ts';
import type { RepoMove } from './types.ts';

const sharedChecksPattern = /^zgeoff\/tools\/\.github\/workflows\/checks\.yml(?:@.*)?$/u;
const localChecksPath = './.github/workflows/checks.yml';

// A local call of checks.yml counts only in zgeoff/tools itself. Any other repo that keeps its own
// checks.yml has not moved to the shared one.
export function pickRepoMove(
  workflows: readonly unknown[],
  repoSlug: string | undefined,
): RepoMove {
  const calls = workflows.flatMap((workflow) => {
    const jobs = findMember(workflow, 'jobs');

    return typeof jobs === 'object' && jobs !== null
      ? Object.values(jobs).map((job: unknown) => findMember(job, 'uses'))
      : [];
  });

  if (repoSlug === 'zgeoff/tools' && calls.includes(localChecksPath)) {
    return 'tools';
  }

  return calls.some((uses) => typeof uses === 'string' && sharedChecksPattern.test(uses))
    ? 'shared'
    : 'none';
}
