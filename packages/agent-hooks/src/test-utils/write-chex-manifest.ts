import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Writes the package.json of an installed @zgeoff/chex under the folder's node_modules.
export async function writeChexManifest(folder: string, manifest: string): Promise<void> {
  await mkdir(join(folder, 'node_modules/@zgeoff/chex'), { recursive: true });
  await writeFile(join(folder, 'node_modules/@zgeoff/chex/package.json'), manifest);
}
