import path from 'node:path';

// Codex reads a repo's skills from .agents/skills, so a read there loads a skill even in a repo
// whose .claude/skills is a folder of its own.
export function buildSkillReadDirs(
  projectDir: string,
  skillsDirs: readonly string[],
): readonly string[] {
  return [path.join(projectDir, '.agents', 'skills'), ...skillsDirs];
}
