import { collectNewUnknowns } from './collect-new-unknowns.ts';
import { recordWarnedSkills } from './record-warned-skills.ts';
import { resolveStateDir } from './resolve-state-dir.ts';
import type { SessionState } from './types.ts';

// Returns the entries the session still needs a warning about, and records their skills as warned.
export async function recordNewUnknowns<Entry>(
  session: SessionState,
  unknown: readonly Entry[],
  findSkill: (entry: Entry) => string | null,
): Promise<readonly Entry[]> {
  const newSkills = await recordWarnedSkills(
    resolveStateDir(session),
    unknown.flatMap((entry) => findSkill(entry) ?? []),
  );

  return collectNewUnknowns(unknown, newSkills, findSkill);
}
