import { recordNewUnknowns } from './record-new-unknowns.ts';
import type { EditEntry, SessionState } from './types.ts';

// Leaves each edit only the missing skills the session has had no warning about, and records them.
export async function recordEditWarnings(
  session: SessionState,
  entries: readonly EditEntry[],
): Promise<readonly EditEntry[]> {
  const unknown = await recordNewUnknowns(
    session,
    entries.flatMap((entry) => entry.plan.unknown),
    (entry) => entry.skill,
  );

  return entries.map((entry) => ({
    filePath: entry.filePath,
    plan: { missing: entry.plan.missing, unknown },
  }));
}
