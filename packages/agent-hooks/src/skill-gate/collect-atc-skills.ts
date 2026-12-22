import { isRecord } from '@zgeoff/std';
import { findATCSkillName } from './find-atc-skill-name.ts';

// Claude Code writes the names of the skills a session can load to its transcript. The hook gets no
// other word of a plugin folder: an atc variable in its environment can come from a parent session.
export function collectATCSkills(transcript: string): readonly string[] {
  const names = transcript
    .split('\n')
    .filter((line) => line.includes('"skill_listing"'))
    .flatMap((line) => collectListedNames(line))
    .flatMap((name) => findATCSkillName(name) ?? []);

  return [...new Set(names)];
}

function collectListedNames(line: string): readonly string[] {
  const entry = parseEntry(line);

  if (!isRecord(entry) || entry['type'] !== 'attachment' || !isRecord(entry['attachment'])) {
    return [];
  }

  const names = entry['attachment']['names'];

  return entry['attachment']['type'] === 'skill_listing' && Array.isArray(names)
    ? names.filter((name: unknown) => typeof name === 'string')
    : [];
}

function parseEntry(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}
