import path from 'node:path';
import { match } from 'ts-pattern';
import type { Harness } from '../harness.ts';

export function buildSkillsDirs(
  projectDir: string,
  homeDir: string | null,
  harness: Harness,
  codexHome?: string,
): readonly string[] {
  const dirs = [path.join(projectDir, '.claude', 'skills')];

  if (homeDir !== null) {
    const folder = match(harness)
      .with('claude-code', () => '.claude')
      .with('codex', () => '.agents')
      .exhaustive();

    dirs.push(path.join(homeDir, folder, 'skills'));
  }

  if (harness === 'codex' && codexHome !== undefined) {
    dirs.push(path.join(codexHome, 'skills'));
  }

  return dirs;
}
