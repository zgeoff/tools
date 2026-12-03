import { findMember } from './find-member.ts';

// The labels of a runs-on value, whether it is one label, a list or a map with labels.
export function collectRunnerLabels(runsOn: unknown): string[] {
  return [runsOn, findMember(runsOn, 'labels')]
    .flat()
    .filter((label): label is string => typeof label === 'string');
}
