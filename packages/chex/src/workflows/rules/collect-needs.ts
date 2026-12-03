import { findMember } from '../find-member.ts';
import { isList } from '../is-list.ts';
import type { Job } from '../types.ts';

export function collectNeeds(job: Job): string[] {
  const needs = findMember(job.definition, 'needs');

  if (typeof needs === 'string') {
    return [needs];
  }

  return isList(needs) ? needs.filter((need): need is string => typeof need === 'string') : [];
}
