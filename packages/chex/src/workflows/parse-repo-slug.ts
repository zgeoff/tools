const remotePattern =
  /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)github\.com[:/](?<slug>[^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/u;

// The `owner/name` of a GitHub remote URL, or undefined for any other URL.
export function parseRepoSlug(remoteURL: string): string | undefined {
  return remotePattern.exec(remoteURL.trim())?.groups?.['slug'];
}
