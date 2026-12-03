import { collectExpressionReferences } from '../collect-expression-references.ts';
import { collectRunnerLabels } from '../collect-runner-labels.ts';
import { findMember } from '../find-member.ts';
import { isList } from '../is-list.ts';
import type { Job } from '../types.ts';
import { isARMLabel } from './is-arm-label.ts';

// The first runner a matrix gives `runs-on` that is not an ubuntu x64 one, when `runs-on` reads a
// matrix key such as `${{ matrix.os }}`. The labels come from the key's list and from each include
// entry, which GitHub merges into the matrix.
export function findMatrixRunner(job: Job): string | undefined {
  const matrix = findMember(findMember(job.definition, 'strategy'), 'matrix');

  const references = collectRunnerLabels(findMember(job.definition, 'runs-on')).flatMap((label) =>
    collectExpressionReferences(label),
  );

  const keys = references.flatMap((reference) =>
    reference.startsWith('matrix.') ? [reference.slice('matrix.'.length)] : [],
  );

  const include = findMember(matrix, 'include');
  const entries = isList(include) ? include : [];
  const labels: unknown[] = [];

  for (const key of keys) {
    labels.push(...[findMember(matrix, key)].flat());

    for (const entry of entries) {
      labels.push(findMember(entry, key));
    }
  }

  return labels.find(
    (label): label is string =>
      typeof label === 'string' && (!label.startsWith('ubuntu-') || isARMLabel(label)),
  );
}
