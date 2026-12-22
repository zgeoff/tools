// atc copies a session's skills into a plugin folder of its own. The folder has no manifest, so
// Claude Code names the plugin after the folder, and puts that name before each skill's own.
const ATC_SKILL_PREFIX = 'atc-skills:';

export function findATCSkillName(listedName: string): string | null {
  return listedName.startsWith(ATC_SKILL_PREFIX) ? listedName.slice(ATC_SKILL_PREFIX.length) : null;
}
