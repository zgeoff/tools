import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isRecord } from '@zgeoff/std';

// Records that the session gets a warning about each skill, and returns the skills it had none
// about. Each skill gets a file that only one of several hooks running at once can create.
export async function recordWarnedSkills(
  stateDir: string | null,
  skills: readonly string[],
): Promise<readonly string[]> {
  if (stateDir === null || skills.length === 0) {
    return skills;
  }

  const warnedDir = path.join(stateDir, 'warned-skills');

  try {
    await mkdir(warnedDir, { recursive: true });
  } catch {
    return skills;
  }

  const recorded = await Promise.all(
    [...new Set(skills)].map(async (skill) => {
      const isNew = await writeWarnedSkill(warnedDir, skill);

      return isNew ? [skill] : [];
    }),
  );

  return recorded.flat();
}

// A record that cannot be written leaves the warning on, so the session still hears of the skill.
async function writeWarnedSkill(warnedDir: string, skill: string): Promise<boolean> {
  try {
    const recordPath = path.join(warnedDir, `${encodeURIComponent(skill)}.warned`);

    await writeFile(recordPath, '', { flag: 'wx' });

    return true;
  } catch (error) {
    return !(isRecord(error) && error['code'] === 'EEXIST');
  }
}
