import path from 'node:path';

// The repo's skills come first, then the user's: Claude Code reads ~/.claude/skills, and Codex
// reads ~/.agents/skills.
export function buildSkillsDirs(projectDir: string, homeDir: string | null): readonly string[] {
  const projectSkillsDir = path.join(projectDir, '.claude', 'skills');

  if (homeDir === null) {
    return [projectSkillsDir];
  }

  return [
    projectSkillsDir,
    path.join(homeDir, '.claude', 'skills'),
    path.join(homeDir, '.agents', 'skills'),
  ];
}
