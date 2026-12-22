// Keeps the first entry of each skill the session has had no warning about, and each entry that
// names no skill.
export function collectNewUnknowns<Entry>(
  unknown: readonly Entry[],
  newSkills: readonly string[],
  findSkill: (entry: Entry) => string | null,
): readonly Entry[] {
  const seen = new Set<string>();

  return unknown.filter((entry) => {
    const skill = findSkill(entry);

    if (skill === null) {
      return true;
    }

    if (seen.has(skill)) {
      return false;
    }

    seen.add(skill);

    return newSkills.includes(skill);
  });
}
