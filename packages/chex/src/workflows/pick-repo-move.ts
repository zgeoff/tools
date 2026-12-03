import { findMember } from './find-member.ts';
import type { RepoMove } from './types.ts';

const sharedChecksPattern = /^zgeoff\/tools\/\.github\/workflows\/checks\.yml(?:@.*)?$/u;
const localChecksPath = './.github/workflows/checks.yml';

// A repo that calls the shared checks.yml gets the two-workflow rules; one that doesn't keeps the
// old rules until every repo has moved. A local call counts only in zgeoff/tools itself.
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
