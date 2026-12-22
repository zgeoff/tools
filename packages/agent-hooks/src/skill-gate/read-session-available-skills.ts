import { readAvailableSkills } from './read-available-skills.ts';
import type { SessionSkills } from './types.ts';

export async function readSessionAvailableSkills(
  skillsDirs: readonly string[],
  sessionSkills: SessionSkills,
): Promise<readonly string[]> {
  const installed = await readAvailableSkills(skillsDirs);

  return [...installed, ...sessionSkills.atcSkills];
}
