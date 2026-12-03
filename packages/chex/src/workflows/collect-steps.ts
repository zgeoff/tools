import { findMember } from './find-member.ts';
import { isList } from './is-list.ts';
import type { Job } from './types.ts';

export function collectSteps(job: Job): readonly unknown[] {
  const steps = findMember(job.definition, 'steps');

  return isList(steps) ? steps : [];
}
