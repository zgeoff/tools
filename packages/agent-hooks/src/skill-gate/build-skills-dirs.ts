import path from 'node:path';
import { match } from 'ts-pattern';
import type { Harness } from '../harness.ts';

// Each harness loads the user's skills from its own folder: Claude Code from ~/.claude/skills and
// Codex from ~/.agents/skills. A skill in the other one is one the session cannot load.
export function buildSkillsDirs(
  projectDir: string,
  homeDir: string | null,
  harness: Harness,
): readonly string[] {
  const projectSkillsDir = path.join(projectDir, '.claude', 'skills');

  if (homeDir === null) {
    return [projectSkillsDir];
  }

  const userSkillsDir = match(harness)
    .with('claude-code', () => path.join(homeDir, '.claude', 'skills'))
    .with('codex', () => path.join(homeDir, '.agents', 'skills'))
    .exhaustive();

  return [projectSkillsDir, userSkillsDir];
}
