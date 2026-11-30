import path from 'node:path';

export async function readAvailableSkills(
  skillsDirs: readonly string[],
): Promise<readonly string[]> {
  const skills = new Set<string>();

  for (const skillsDir of skillsDirs) {
    const scan = new Bun.Glob('*/SKILL.md').scan({ cwd: skillsDir, followSymlinks: true });

    try {
      for await (const skillFile of scan) {
        skills.add(path.dirname(skillFile));
      }
    } catch {
      // Bun's glob scan throws when the skills folder is missing, and such a folder has no skills.
    }
  }

  return [...skills];
}
