import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';

// stat follows a symlink, so a dangling link counts as no file, and so does a file the session
// cannot read.
export async function probeFile(filePath: string): Promise<boolean> {
  const stats = await stat(filePath).catch(() => null);

  if (stats?.isFile() !== true) {
    return false;
  }

  const readable = await access(filePath, constants.R_OK).then(
    () => true,
    () => false,
  );

  return readable;
}
