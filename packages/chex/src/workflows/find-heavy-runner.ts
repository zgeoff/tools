import { collectRunnerLabels } from './collect-runner-labels.ts';
import { expressionOpening } from './constants.ts';
import { findMember } from './find-member.ts';

// Any runner but a GitHub-hosted Ubuntu one counts as heavy: macOS, Windows, self-hosted, or a
// runner group. A runner chosen by an expression is left alone, because GitHub resolves it only
// when the job runs.
export function findHeavyRunner(runsOn: unknown): string | undefined {
  if (findMember(runsOn, 'group') !== undefined) {
    return 'a runner group';
  }

  const labels = collectRunnerLabels(runsOn);

  if (labels.some((label) => label.includes(expressionOpening))) {
    return undefined;
  }

  return labels.find((label) => !label.startsWith('ubuntu-'));
}
