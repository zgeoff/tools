import { findMember } from '../find-member.ts';
import { getTopLevelLine } from '../get-top-level-line.ts';
import type { MovedRepo, WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { findFileFilter } from './find-file-filter.ts';
import type { RuleFinding } from './types.ts';

export function collectPathFilterFindings(
  workflow: WorkflowContext,
  repo: MovedRepo,
): RuleFinding[] {
  const isPR = workflow.path.endsWith('/pr.yml');

  if (!isPR && !workflow.path.endsWith('/main.yml')) {
    return [];
  }

  const onLine = getTopLevelLine(workflow.lines, 'on');
  const on = findMember(workflow.workflow, 'on');

  const triggerFindings = [...workflow.triggers].flatMap((event) => {
    const filter = ['paths', 'paths-ignore'].find(
      (key) => findMember(findMember(on, event), key) !== undefined,
    );

    return filter === undefined
      ? []
      : [
          buildRuleFinding(
            'path-filter',
            onLine,
            `on.${event}.${filter} filters the workflow by files; remove it, and let paths-changed.yml or pick-tests.yml skip jobs by their files`,
            [onLine],
          ),
        ];
  });

  const jobFindings = isPR
    ? workflow.jobs.flatMap((job) => {
        const filter = findFileFilter(job, repo.move);

        return filter === undefined
          ? []
          : [
              buildRuleFinding(
                'path-filter',
                job.line,
                `job ${job.id} skips on its files with ${filter}; call paths-changed.yml instead, so every repo skips the same way`,
                [job.line],
              ),
            ];
      })
    : [];

  return [...triggerFindings, ...jobFindings];
}
