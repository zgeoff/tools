import { simpleGit } from 'simple-git';

const remotePattern =
  /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)github\.com[:/](?<slug>[^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/u;

// The `owner/name` of the origin remote of the repo at the folder, or undefined when it has no
// origin on GitHub or git cannot say.
export async function readOriginSlug(folder: string): Promise<string | undefined> {
  try {
    const url = await simpleGit(folder).raw(['remote', 'get-url', 'origin']);

    return remotePattern.exec(url.trim())?.groups?.['slug'];
  } catch {
    return undefined;
  }
}
