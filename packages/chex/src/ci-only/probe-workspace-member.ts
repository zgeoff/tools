import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { readWorkspaceMembers } from './read-workspace-members.ts';

// True when a package.json in a folder above this one lists this folder as a workspace package.
// The workspace root itself is not a member, and neither is a folder in no workspace.
export function probeWorkspaceMember(folder: string): boolean {
  let real: string;

  try {
    real = realpathSync(folder);
  } catch {
    return false;
  }

  for (let above = dirname(real); above !== dirname(above); above = dirname(above)) {
    const members = readWorkspaceMembers(above);

    if (members !== null) {
      return members.some((member) => safeRealpath(member.folder) === real);
    }
  }

  return false;
}

function safeRealpath(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}
