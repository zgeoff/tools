import { findMember } from '../find-member.ts';
import type { Job } from '../types.ts';

export function findJobEnvironment(job: Job): string | undefined {
  const environment = findMember(job.definition, 'environment');
  const name = typeof environment === 'string' ? environment : findMember(environment, 'name');

  return typeof name === 'string' ? name : undefined;
}
