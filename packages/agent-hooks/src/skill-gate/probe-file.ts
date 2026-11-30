import { stat } from 'node:fs/promises';

// stat follows a symlink, so a dangling link counts as no file.
export async function probeFile(filePath: string): Promise<boolean> {
  const stats = await stat(filePath).catch(() => null);

  return stats?.isFile() === true;
}
